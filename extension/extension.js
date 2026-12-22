import { Extension } from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';

import { parseCpuSnapshot, cpuPercentFromSnapshots, parseMemInfo, memPercentFromMemInfo } from './lib/procStats.js';
import { parseNetDev, combinedThroughputBytes } from './lib/netStats.js';
import { isPhysicalInterface } from './lib/netFilter.js';
import { formatByteRate, bytesPerSecond } from './lib/rateFormatter.js';
import { diskPercentFromSizes } from './lib/diskUsage.js';
import { buildOverlayWidget, updateSparkline } from './lib/widget.js';

const EDGE_MARGIN = 12;
const DISK_SAMPLE_INTERVAL_TICKS = 5;

export default class MonitorOverlayExtension extends Extension {
    enable() {
        const { actor, rows } = buildOverlayWidget();
        this._actor = actor;
        this._rows = rows;
        this._tickCount = 0;
        this._prevCpu = null;
        this._prevNet = null;
        this._prevNetTimeMicros = null;
        this._lastDiskPercent = undefined;
        this._settings = this.getSettings();

        // Click-through is achieved by leaving the actor tree non-reactive
        // (its default), not by an addChrome() option: this Shell version's
        // addChrome() only recognizes trackFullscreen/affectsStruts, and
        // throws on an unrecognized parameter like the `affectsInputRegion`
        // this code used to pass.
        Main.layoutManager.addChrome(actor, { trackFullscreen: true });
        actor.connect('notify::width', () => this._positionWidget());
        actor.connect('notify::height', () => this._positionWidget());

        this._applyOpacity();
        this._applyRowVisibility();
        this._positionWidget();

        this._settingsChangedId = this._settings.connect('changed', (_settings, key) => this._onSettingChanged(key));

        this._timeoutId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 1, () => {
            this._tick();
            return GLib.SOURCE_CONTINUE;
        });

        this._monitorsChangedId = Main.layoutManager.connect('monitors-changed', () => this._positionWidget());

        this._isLocked = false;
        // Hidden state is expressed as opacity, not `actor.visible`:
        // `trackFullscreen: true` makes LayoutManager._updateActorVisibility()
        // the sole owner of `.visible` (it recomputes it on every fullscreen,
        // monitor, and session-mode change), so a competing `.hide()`/`.show()`
        // here would just get overwritten by the next such event while the
        // overview is open. Opacity is never touched by that code path.
        this._overviewShowId = Main.overview.connect('showing', () => {
            this._actor.opacity = 0;
        });
        this._overviewHideId = Main.overview.connect('hiding', () => {
            if (!this._isLocked) {
                this._applyOpacity();
            }
        });

        if (Main.screenShield) {
            this._sessionModeId = Main.screenShield.connect('locked-changed', () => {
                this._isLocked = Main.screenShield.locked;
                if (this._isLocked) {
                    this._actor.opacity = 0;
                } else if (!Main.overview.visible) {
                    this._applyOpacity();
                }
            });
        }

        console.log('MonitorOverlay: enabled');
    }

    disable() {
        if (this._timeoutId) {
            GLib.source_remove(this._timeoutId);
            this._timeoutId = null;
        }
        if (this._monitorsChangedId) {
            Main.layoutManager.disconnect(this._monitorsChangedId);
            this._monitorsChangedId = null;
        }
        if (this._overviewShowId) {
            Main.overview.disconnect(this._overviewShowId);
            this._overviewShowId = null;
        }
        if (this._overviewHideId) {
            Main.overview.disconnect(this._overviewHideId);
            this._overviewHideId = null;
        }
        if (this._sessionModeId && Main.screenShield) {
            Main.screenShield.disconnect(this._sessionModeId);
            this._sessionModeId = null;
        }
        if (this._settingsChangedId && this._settings) {
            this._settings.disconnect(this._settingsChangedId);
            this._settingsChangedId = null;
        }
        this._settings = null;
        if (this._actor) {
            Main.layoutManager.removeChrome(this._actor);
            this._actor.destroy();
            this._actor = null;
        }
        this._rows = null;
        this._prevCpu = null;
        this._prevNet = null;
        this._prevNetTimeMicros = null;
        this._lastDiskPercent = undefined;
        this._tickCount = 0;
        this._isLocked = false;

        console.log('MonitorOverlay: disabled');
    }

    _positionWidget() {
        const monitor = Main.layoutManager.primaryMonitor;
        if (!monitor) {
            // Momentarily null during a monitor add/remove/change transition;
            // the next 'monitors-changed' or notify::width/height retries.
            return;
        }
        const workArea = Main.layoutManager.getWorkAreaForMonitor(monitor.index);
        const corner = this._settings.get_string('corner');
        const isRight = corner.endsWith('right');
        const isBottom = corner.startsWith('bottom');
        const x = isRight
            ? workArea.x + workArea.width - this._actor.width - EDGE_MARGIN
            : workArea.x + EDGE_MARGIN;
        const y = isBottom
            ? workArea.y + workArea.height - this._actor.height - EDGE_MARGIN
            : workArea.y + EDGE_MARGIN;
        this._actor.set_position(x, y);
    }

    _applyOpacity() {
        this._actor.opacity = Math.round(this._settings.get_double('opacity') * 255);
    }

    _applyRowVisibility() {
        this._rows.cpu.actor.visible = this._settings.get_boolean('show-cpu');
        this._rows.ram.actor.visible = this._settings.get_boolean('show-ram');
        this._rows.disk.actor.visible = this._settings.get_boolean('show-disk');
        this._rows.net.actor.visible = this._settings.get_boolean('show-net');
    }

    _onSettingChanged(key) {
        switch (key) {
            case 'corner':
                this._positionWidget();
                break;
            case 'opacity':
                this._applyOpacity();
                break;
            case 'show-cpu':
                this._rows.cpu.actor.visible = this._settings.get_boolean('show-cpu');
                break;
            case 'show-ram':
                this._rows.ram.actor.visible = this._settings.get_boolean('show-ram');
                break;
            case 'show-disk':
                this._rows.disk.actor.visible = this._settings.get_boolean('show-disk');
                break;
            case 'show-net':
                this._rows.net.actor.visible = this._settings.get_boolean('show-net');
                break;
        }
    }

    _readFile(path) {
        const [, contents] = GLib.file_get_contents(path);
        return new TextDecoder('utf-8').decode(contents);
    }

    _hasDevice(name) {
        return Gio.File.new_for_path(`/sys/class/net/${name}/device`).query_exists(null);
    }

    _readDiskPercent() {
        const info = Gio.File.new_for_path('/').query_filesystem_info('filesystem::size,filesystem::free', null);
        const total = info.get_attribute_uint64('filesystem::size');
        const free = info.get_attribute_uint64('filesystem::free');
        return diskPercentFromSizes(total, free);
    }

    _tick() {
        try {
            this._sample();
        } catch (error) {
            console.warn(`MonitorOverlay: sample tick failed, will retry next tick: ${error}`);
        }
    }

    _sample() {
        const cpuSnapshot = parseCpuSnapshot(this._readFile('/proc/stat').split('\n')[0]);
        if (this._prevCpu) {
            updateSparkline(this._rows.cpu, cpuPercentFromSnapshots(this._prevCpu, cpuSnapshot));
        }
        this._prevCpu = cpuSnapshot;

        const meminfo = parseMemInfo(this._readFile('/proc/meminfo'));
        updateSparkline(this._rows.ram, memPercentFromMemInfo(meminfo));

        const netMap = parseNetDev(this._readFile('/proc/net/dev'));
        const nowMicros = GLib.get_monotonic_time();
        if (this._prevNet) {
            const isPhysical = (name) => isPhysicalInterface(name, this._hasDevice(name));
            const delta = combinedThroughputBytes(this._prevNet, netMap, isPhysical);
            const elapsedMicros = nowMicros - this._prevNetTimeMicros;
            const combinedBytesPerSec = bytesPerSecond(delta.rxBytesDelta + delta.txBytesDelta, elapsedMicros);
            updateSparkline(this._rows.net, combinedBytesPerSec);
            this._rows.net.valueLabel.set_text(formatByteRate(combinedBytesPerSec));
        }
        this._prevNet = netMap;
        this._prevNetTimeMicros = nowMicros;

        this._tickCount++;
        if (this._lastDiskPercent === undefined || this._tickCount % DISK_SAMPLE_INTERVAL_TICKS === 0) {
            this._lastDiskPercent = this._readDiskPercent();
        }
        updateSparkline(this._rows.disk, this._lastDiskPercent);
    }
}

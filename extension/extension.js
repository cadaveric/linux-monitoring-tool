import { Extension } from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import GLib from 'gi://GLib';

import { parseCpuSnapshot, cpuPercentFromSnapshots, parseMemInfo, memPercentFromMemInfo } from './lib/procStats.js';
import { parseNetDev, combinedThroughputBytes } from './lib/netStats.js';
import { isPhysicalInterface } from './lib/netFilter.js';
import { formatBitRate, formatByteRate, bytesPerSecond } from './lib/rateFormatter.js';
import { diskBytesSince, parseDiskStats } from './lib/diskStats.js';
import { diskPercentFromSizes } from './lib/diskUsage.js';
import { parseBattery } from './lib/batteryStats.js';
import { BarMenu } from './lib/barMenu.js';
import { Details } from './lib/details.js';
import { hasDevice, readFile, readFilesystem } from './lib/files.js';
import { METRICS, completeOrder, parseHexColor } from './lib/metrics.js';
import { findSensors, readSensor } from './lib/sensors.js';
import { applyAppearance, buildOverlayWidget, setAlert, updateSparkline } from './lib/widget.js';

const DISK_SPACE_INTERVAL_TICKS = 5;

export default class MonitorOverlayExtension extends Extension {
    enable() {
        this._sensors = findSensors();
        this._widget = buildOverlayWidget(this._sensors);
        const { actor, rows } = this._widget;
        this._actor = actor;
        this._rows = rows;
        this._tickCount = 0;
        this._prevCpu = null;
        this._prevNet = null;
        this._prevNetTimeMicros = null;
        this._prevDisks = null;
        this._prevDiskTimeMicros = null;
        this._lastDiskPercent = undefined;
        this._settings = this.getSettings();

        Main.layoutManager.addChrome(actor, { trackFullscreen: true, affectsStruts: true });

        this._details = new Details(actor, rows, this._sensors, this._settings);
        this._barMenu = new BarMenu(actor, this._settings, this._availableMetrics(), () => this.openPreferences());

        this._setHidden(false);
        this._applyAppearance();
        this._positionWidget();

        this._settingsChangedId = this._settings.connect('changed', (_settings, key) => this._onSettingChanged(key));

        this._startTimer();

        this._monitorsChangedId = Main.layoutManager.connect('monitors-changed', () => {
            this._positionWidget();
            this._applyAppearance();
        });

        this._isLocked = false;
        // Hidden state is expressed as opacity, not `actor.visible`:
        // `trackFullscreen: true` makes LayoutManager._updateActorVisibility()
        // the sole owner of `.visible` (it recomputes it on every fullscreen,
        // monitor, and session-mode change), so a competing `.hide()`/`.show()`
        // here would just get overwritten by the next such event while the
        // overview is open. Opacity is never touched by that code path.
        this._overviewShowId = Main.overview.connect('showing', () => this._setHidden(true));
        this._overviewHideId = Main.overview.connect('hiding', () => {
            if (!this._isLocked) {
                this._setHidden(false);
            }
        });

        if (Main.screenShield) {
            this._sessionModeId = Main.screenShield.connect('locked-changed', () => {
                this._isLocked = Main.screenShield.locked;
                if (this._isLocked) {
                    this._setHidden(true);
                } else if (!Main.overview.visible) {
                    this._setHidden(false);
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
        this._details?.destroy();
        this._details = null;
        this._barMenu?.destroy();
        this._barMenu = null;
        if (this._actor) {
            Main.layoutManager.removeChrome(this._actor);
            this._actor.destroy();
            this._actor = null;
        }
        this._widget = null;
        this._rows = null;
        this._prevCpu = null;
        this._prevNet = null;
        this._prevNetTimeMicros = null;
        this._prevDisks = null;
        this._prevDiskTimeMicros = null;
        this._lastDiskPercent = undefined;
        this._tickCount = 0;
        this._isLocked = false;

        console.log('MonitorOverlay: disabled');
    }

    _positionWidget() {
        const monitor = Main.layoutManager.primaryMonitor;
        if (!monitor) {
            // Momentarily null during a monitor add/remove/change transition;
            // the next 'monitors-changed' retries.
            return;
        }
        // Must touch the monitor's top edge: LayoutManager._updateRegions()
        // silently creates no strut for a full-width actor that doesn't.
        this._actor.set_position(monitor.x, monitor.y);
        this._actor.width = monitor.width;
    }

    _setHidden(hidden) {
        this._actor.opacity = hidden ? 0 : 255;
        this._actor.reactive = !hidden;
        Object.values(this._rows).forEach(({ actor }) => {
            actor.reactive = !hidden;
        });
        if (hidden) {
            this._details.close();
            this._barMenu.close();
        }
    }

    _availableMetrics() {
        const { fans, gpu, battery } = this._sensors;
        const isAvailable = { gpu: gpu !== null, fan: fans.length > 0, battery: battery !== null };
        return Object.keys(METRICS).filter((key) => isAvailable[key] ?? true);
    }

    _applyAppearance() {
        const settings = this._settings;
        const color = (key) => parseHexColor(settings.get_string(key));
        applyAppearance(this._widget, {
            transparency: settings.get_int('transparency'),
            background: color('background-color'),
            height: settings.get_int('bar-height'),
            fontSize: settings.get_int('font-size'),
            spacing: settings.get_int('spacing'),
            alignment: settings.get_string('alignment'),
            showLabels: settings.get_boolean('show-labels'),
            showGraphs: settings.get_boolean('show-graphs'),
            graphWidth: settings.get_int('graph-width'),
            order: completeOrder(settings.get_strv('metric-order')),
            visible: this._availableMetrics().filter((key) => settings.get_boolean(`show-${key}`)),
            colors: Object.fromEntries(Object.keys(METRICS).map((key) => [key, color(`color-${key}`)])),
        }, Main.layoutManager.primaryMonitor?.width ?? Infinity);
    }

    _startTimer() {
        if (this._timeoutId) {
            GLib.source_remove(this._timeoutId);
        }
        this._timeoutId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, this._settings.get_int('update-interval'), () => {
            this._tick();
            return GLib.SOURCE_CONTINUE;
        });
    }

    _onSettingChanged(key) {
        if (key === 'update-interval') {
            this._startTimer();
        } else {
            this._applyAppearance();
        }
    }

    _tick() {
        try {
            this._sample();
            // At fractional positions a label's own redraw area can miss the
            // top pixel row of its digits, leaving traces of the old value.
            this._actor.queue_redraw();
        } catch (error) {
            console.warn(`MonitorOverlay: sample tick failed, will retry next tick: ${error}`);
        }
    }

    _sample() {
        const statText = readFile('/proc/stat');
        const cpuSnapshot = parseCpuSnapshot(statText.split('\n')[0]);
        let cpuPercent = null;
        if (this._prevCpu) {
            cpuPercent = cpuPercentFromSnapshots(this._prevCpu, cpuSnapshot);
            updateSparkline(this._rows.cpu, cpuPercent);
        }
        this._prevCpu = cpuSnapshot;
        const cpuTemperature = this._sensors.cpuTemperature ? readSensor(this._sensors.cpuTemperature) : null;
        setAlert(this._rows.cpu, cpuTemperature >= this._settings.get_int('alert-cpu') * 1000);

        const meminfoText = readFile('/proc/meminfo');
        const ramPercent = memPercentFromMemInfo(parseMemInfo(meminfoText));
        updateSparkline(this._rows.ram, ramPercent);
        setAlert(this._rows.ram, ramPercent >= this._settings.get_int('alert-ram'));

        const netMap = parseNetDev(readFile('/proc/net/dev'));
        const nowMicros = GLib.get_monotonic_time();
        const isPhysical = (name) => isPhysicalInterface(name, hasDevice('net', name));
        let rxPerSecond = 0;
        let txPerSecond = 0;
        if (this._prevNet) {
            const delta = combinedThroughputBytes(this._prevNet, netMap, isPhysical);
            const elapsedMicros = nowMicros - this._prevNetTimeMicros;
            rxPerSecond = bytesPerSecond(delta.rxBytesDelta, elapsedMicros);
            txPerSecond = bytesPerSecond(delta.txBytesDelta, elapsedMicros);
            const formatNetwork = this._settings.get_string('network-unit') === 'bits' ? formatBitRate : formatByteRate;
            updateSparkline(this._rows.net, rxPerSecond + txPerSecond, formatNetwork(rxPerSecond + txPerSecond));
        }
        this._prevNet = netMap;
        this._prevNetTimeMicros = nowMicros;

        const disks = parseDiskStats(readFile('/proc/diskstats'), (name) => hasDevice('block', name));
        const diskTimeMicros = GLib.get_monotonic_time();
        let readPerSecond = 0;
        let writtenPerSecond = 0;
        if (this._prevDisks) {
            const { readBytes, writtenBytes } = diskBytesSince(this._prevDisks, disks);
            const elapsedMicros = diskTimeMicros - this._prevDiskTimeMicros;
            readPerSecond = bytesPerSecond(readBytes, elapsedMicros);
            writtenPerSecond = bytesPerSecond(writtenBytes, elapsedMicros);
            updateSparkline(this._rows.disk, readPerSecond + writtenPerSecond, formatByteRate(readPerSecond + writtenPerSecond));
        }
        this._prevDisks = disks;
        this._prevDiskTimeMicros = diskTimeMicros;

        this._tickCount++;
        if (this._lastDiskPercent === undefined || this._tickCount % DISK_SPACE_INTERVAL_TICKS === 0) {
            const { used, free } = readFilesystem('/');
            this._lastDiskPercent = diskPercentFromSizes(used + free, free);
        }
        setAlert(this._rows.disk, this._lastDiskPercent >= this._settings.get_int('alert-disk'));

        const gpuPercent = this._sensors.gpu ? readSensor(this._sensors.gpu.busy) : null;
        if (gpuPercent !== null) {
            updateSparkline(this._rows.gpu, gpuPercent);
        }

        const fanSpeeds = this._sensors.fans.map(readSensor);
        if (fanSpeeds.some((rpm) => rpm !== null)) {
            const fastest = Math.max(...fanSpeeds);
            updateSparkline(this._rows.fan, fastest, `${fastest} RPM`);
        }

        const battery = this._sensors.battery ? parseBattery(readFile(`${this._sensors.battery}/uevent`)) : null;
        if (battery) {
            updateSparkline(this._rows.battery, battery.watts, `${battery.percent}%`);
            setAlert(this._rows.battery, battery.status === 'Discharging' && battery.percent <= this._settings.get_int('alert-battery'));
        }

        this._details.update({
            statText, cpuPercent, cpuTemperature, meminfoText, netMap, isPhysical, rxPerSecond, txPerSecond,
            readPerSecond, writtenPerSecond, gpuPercent, fanSpeeds, battery,
        });
    }
}

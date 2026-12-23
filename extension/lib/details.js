import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

import { DetailsMenu } from './detailsMenu.js';
import { parseDiskTotals, parseMounts } from './diskStats.js';
import { diskPercentFromSizes } from './diskUsage.js';
import { hasDevice, listDirectory, readFile, readFilesystem } from './files.js';
import { SCAN_COMMAND, parseProcessScan, topByCpu, topByMemory } from './processStats.js';
import { cpuPercentFromSnapshots, parseCoreSnapshots, parseCpuInfo, parseMemDetails } from './procStats.js';
import { bytesPerSecond, formatByteRate, formatBytes, formatDuration } from './rateFormatter.js';

const LIST_LENGTH = 5;
const CPU_TEMPERATURE_SENSORS = ['k10temp', 'zenpower', 'coretemp', 'cpu_thermal'];

function findCpuTemperatureFile() {
    for (const entry of listDirectory('/sys/class/hwmon')) {
        const path = `/sys/class/hwmon/${entry}`;
        const input = `${path}/temp1_input`;
        if (CPU_TEMPERATURE_SENSORS.includes(readFile(`${path}/name`).trim()) && GLib.file_test(input, GLib.FileTest.EXISTS)) {
            return input;
        }
    }
    return null;
}

export class Details {
    constructor(barActor, rows, openPreferences) {
        this._cancellable = new Gio.Cancellable();
        this._temperatureFile = findCpuTemperatureFile();
        this._scanPending = false;
        this._sample = null;

        const build = (options) => new DetailsMenu({ ...options, openPreferences });
        this._cpu = build({
            row: rows.cpu,
            title: 'Processor',
            stats: [['usage', 'Usage'], ['speed', 'Average speed'], ['temperature', 'Temperature'], ['load', 'Load average'], ['uptime', 'Uptime']],
            listTitle: 'Top processes',
            showCores: true,
            onOpen: () => {
                this._prevCores = null;
                this._prevScan = null;
                this.update();
            },
        });
        this._ram = build({
            row: rows.ram,
            title: 'Memory',
            stats: [['used', 'In use'], ['available', 'Available'], ['cached', 'Cached'], ['swap', 'Swap']],
            listTitle: 'Top processes',
            onOpen: () => this.update(),
        });
        this._disk = build({
            row: rows.disk,
            title: 'Disk',
            stats: [['read', 'Read'], ['write', 'Write']],
            listTitle: 'Drives',
            onOpen: () => {
                this._prevDisk = null;
                this._showDrives();
                this.update();
            },
        });
        this._net = build({
            row: rows.net,
            title: 'Network',
            stats: [['down', 'Download'], ['up', 'Upload'], ['received', 'Received since startup'], ['sent', 'Sent since startup']],
            listTitle: 'Connections',
            onOpen: () => {
                this._showConnections();
                this.update();
            },
        });

        this._menus = [this._cpu, this._ram, this._disk, this._net];
        this._manager = new PopupMenu.PopupMenuManager(barActor);
        this._menus.forEach(({ menu }) => this._manager.addMenu(menu));
    }

    update(sample = this._sample) {
        this._sample = sample;
        const open = this._menus.find((menu) => menu.isOpen);
        if (!open || !sample) {
            return;
        }
        switch (open) {
            case this._cpu:
                this._updateCpu(sample);
                break;
            case this._ram:
                this._updateRam(sample);
                break;
            case this._disk:
                this._updateDisk();
                break;
            case this._net:
                this._updateNet(sample);
                break;
        }
        open.redraw();
    }

    close() {
        this._menus.forEach(({ menu }) => menu.close({ animate: false }));
    }

    destroy() {
        this._cancellable.cancel();
        this._menus.forEach((menu) => menu.destroy());
    }

    _updateCpu({ statText, cpuPercent }) {
        const cores = parseCoreSnapshots(statText);
        this._cpu.setCores(cores.map((core, i) => (this._prevCores?.[i] ? cpuPercentFromSnapshots(this._prevCores[i], core) : 0)));
        this._prevCores = cores;
        this._cpu.setStats({
            usage: cpuPercent === null ? '–' : `${Math.round(cpuPercent)}%`,
            temperature: this._temperatureFile ? `${Math.round(Number(readFile(this._temperatureFile)) / 1000)} °C` : null,
            load: readFile('/proc/loadavg').split(' ').slice(0, 3).join('  '),
            uptime: formatDuration(Number(readFile('/proc/uptime').split(' ')[0])),
        });
        this._scanProcesses((text) => {
            const { model, averageMhz } = parseCpuInfo(text);
            this._cpu.setSubtitle(model);
            this._cpu.setStats({ speed: averageMhz === null ? null : `${(averageMhz / 1000).toFixed(2)} GHz` });
            const scan = parseProcessScan(text);
            const top = this._prevScan ? topByCpu(this._prevScan, scan, LIST_LENGTH) : [];
            if (top.length > 0) {
                this._cpu.setList(top.map(({ name, percent }) => ({ name, value: `${percent.toFixed(1)}%` })));
            }
            this._prevScan = scan;
        });
    }

    _updateRam({ meminfoText }) {
        const mem = parseMemDetails(meminfoText);
        this._ram.setSubtitle(`${formatBytes(mem.total)} total`);
        this._ram.setStats({
            used: formatBytes(mem.total - mem.available),
            available: formatBytes(mem.available),
            cached: formatBytes(mem.cached),
            swap: mem.swapTotal > 0 ? `${formatBytes(mem.swapTotal - mem.swapFree)} of ${formatBytes(mem.swapTotal)}` : null,
        });
        this._scanProcesses((text) => {
            const top = topByMemory(parseProcessScan(text), LIST_LENGTH);
            this._ram.setList(top.map(({ name, memoryBytes }) => ({ name, value: formatBytes(memoryBytes) })));
        });
    }

    _updateDisk() {
        const now = GLib.get_monotonic_time();
        const totals = parseDiskTotals(readFile('/proc/diskstats'), (name) => hasDevice('block', name));
        if (this._prevDisk) {
            const elapsed = now - this._prevDisk.now;
            this._disk.setStats({
                read: formatByteRate(bytesPerSecond(totals.readBytes - this._prevDisk.readBytes, elapsed)),
                write: formatByteRate(bytesPerSecond(totals.writtenBytes - this._prevDisk.writtenBytes, elapsed)),
            });
        }
        this._prevDisk = { ...totals, now };
    }

    _updateNet({ netMap, isPhysical, rxPerSecond, txPerSecond }) {
        const interfaces = [...netMap].filter(([name]) => isPhysical(name)).map(([, counters]) => counters);
        const sum = (key) => interfaces.reduce((total, counters) => total + counters[key], 0);
        this._net.setStats({
            down: formatByteRate(rxPerSecond),
            up: formatByteRate(txPerSecond),
            received: formatBytes(sum('rxBytes')),
            sent: formatBytes(sum('txBytes')),
        });
    }

    _showDrives() {
        this._disk.setList(parseMounts(readFile('/proc/self/mounts')).slice(0, LIST_LENGTH).map((path) => {
            const { used, free } = readFilesystem(path);
            const percent = Math.round(diskPercentFromSizes(used + free, free));
            return { name: path, value: `${formatBytes(used)} of ${formatBytes(used + free)} (${percent}%)` };
        }));
    }

    _showConnections() {
        this._run(['ip', '-j', '-4', 'addr'], (text) => {
            const connections = JSON.parse(text)
                .filter(({ ifname, addr_info: addresses }) => ifname !== 'lo' && addresses?.length > 0)
                .slice(0, LIST_LENGTH)
                .map(({ ifname, addr_info: addresses }) => ({ name: ifname, value: addresses[0].local }));
            this._net.setList(connections.length > 0 ? connections : [{ name: 'Not connected', value: '' }]);
        });
    }

    _scanProcesses(onResult) {
        if (this._scanPending) {
            return;
        }
        this._scanPending = true;
        this._run(SCAN_COMMAND, onResult, () => {
            this._scanPending = false;
        });
    }

    // Runs outside the Shell process so that slow reads never block the desktop.
    _run(command, onResult, onDone = () => {}) {
        const process = Gio.Subprocess.new(command, Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_SILENCE);
        process.communicate_async(null, this._cancellable, (_process, result) => {
            onDone();
            try {
                const [, stdout] = process.communicate_finish(result);
                onResult(new TextDecoder().decode(stdout.toArray()));
            } catch (error) {
                if (!error.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED)) {
                    console.warn(`MonitorOverlay: ${command[0]} failed: ${error}`);
                }
            }
        });
    }
}

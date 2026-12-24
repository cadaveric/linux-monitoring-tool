import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Soup from 'gi://Soup';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

import { DetailsMenu } from './detailsMenu.js';
import { parseMounts } from './diskStats.js';
import { diskPercentFromSizes } from './diskUsage.js';
import { GPU_SCAN_COMMAND, parseGpuName, parseGpuScan, topByGpu } from './gpuStats.js';
import { hasDevice, readFile, readFilesystem } from './files.js';
import { describeLinks } from './linkStats.js';
import { readLinks } from './links.js';
import { groupAddresses, isPhysicalInterface } from './netFilter.js';
import { SCAN_COMMAND, parseProcessScan, topByCpu, topByMemory } from './processStats.js';
import { cpuPercentFromSnapshots, parseCoreSnapshots, parseCpuInfo, parseMemDetails } from './procStats.js';
import { formatBitRate, formatByteRate, formatBytes, formatDuration, formatTemperature } from './rateFormatter.js';
import { readSensor } from './sensors.js';

const LIST_LENGTH = 5;
const PUBLIC_IP_URL = 'https://api.ipify.org';
const optional = (value, format) => (value === null ? null : format(value));

export class Details {
    constructor(barActor, rows, sensors, settings) {
        this._cancellable = new Gio.Cancellable();
        this._sensors = sensors;
        this._settings = settings;
        this._http = new Soup.Session({ timeout: 5 });
        this._scanPending = false;
        this._linksPending = false;
        this._sample = null;
        this._formatTemperature = (millidegrees) => formatTemperature(millidegrees, settings.get_string('temperature-unit'));

        this._cpu = new DetailsMenu({
            row: rows.cpu,
            title: 'Processor',
            stats: [['usage', 'Usage'], ['speed', 'Average speed'], ['temperature', 'Temperature'], ['load', 'Load average'], ['uptime', 'Uptime']],
            lists: ['Top processes'],
            showCores: true,
            onOpen: () => {
                this._prevCores = null;
                this._prevScan = null;
                this.update();
            },
        });
        this._gpu = new DetailsMenu({
            row: rows.gpu,
            title: 'Graphics',
            stats: [['usage', 'Usage'], ['clock', 'Clock speed'], ['temperature', 'Temperature'], ['power', 'Whole chip power'], ['memory', 'Dedicated memory']],
            lists: ['Top processes'],
            onOpen: () => {
                this._prevGpuScan = null;
                this._showGpuName();
                this.update();
            },
        });
        this._ram = new DetailsMenu({
            row: rows.ram,
            title: 'Memory',
            stats: [['used', 'In use'], ['available', 'Available'], ['cached', 'Cached'], ['swap', 'Swap']],
            lists: ['Top processes'],
            onOpen: () => this.update(),
        });
        this._disk = new DetailsMenu({
            row: rows.disk,
            title: 'Disk',
            stats: [['read', 'Read'], ['write', 'Write']],
            lists: ['Space used'],
            onOpen: () => this.update(),
        });
        this._net = new DetailsMenu({
            row: rows.net,
            title: 'Network',
            stats: [
                ['down', 'Download'], ['up', 'Upload'],
                ['signal', 'Wi-Fi signal'], ['wifiSpeed', 'Wi-Fi link speed (sending)'], ['wiredSpeed', 'Wired link speed'],
                ['received', 'Received since startup'], ['sent', 'Sent since startup'], ['publicIp', 'Public IP'],
            ],
            lists: ['Private IPs', 'Apps and virtual networks'],
            onOpen: () => {
                this._showAddresses();
                this._showPublicIp();
                this.update();
            },
        });
        this._net.setStats(describeLinks([]));

        this._fan = new DetailsMenu({
            row: rows.fan,
            title: 'Cooling',
            stats: [...sensors.fans.map((path, i) => [path, `Fan ${i + 1}`]), ['mode', 'Power mode']],
            lists: ['Temperatures'],
            onOpen: () => this.update(),
        });
        this._fan.setSubtitle('Fastest fan');
        this._battery = new DetailsMenu({
            row: rows.battery,
            title: 'Battery',
            stats: [['status', 'Status'], ['time', 'Time'], ['power', 'Power'], ['energy', 'Energy'], ['health', 'Health'], ['cycles', 'Charge cycles']],
            onOpen: () => this.update(),
        });
        this._battery.setSubtitle('Power use');

        this._menus = [this._cpu, this._gpu, this._ram, this._disk, this._net, this._fan, this._battery];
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
            case this._gpu:
                this._updateGpu(sample);
                break;
            case this._ram:
                this._updateRam(sample);
                break;
            case this._disk:
                this._updateDisk(sample);
                break;
            case this._net:
                this._updateNet(sample);
                break;
            case this._fan:
                this._updateFan(sample);
                break;
            case this._battery:
                this._updateBattery(sample);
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

    _updateCpu({ statText, cpuPercent, cpuTemperature }) {
        const cores = parseCoreSnapshots(statText);
        this._cpu.setCores(cores.map((core, i) => (this._prevCores?.[i] ? cpuPercentFromSnapshots(this._prevCores[i], core) : 0)));
        this._prevCores = cores;
        this._cpu.setStats({
            usage: cpuPercent === null ? '–' : `${Math.round(cpuPercent)}%`,
            temperature: optional(cpuTemperature, this._formatTemperature),
            load: readFile('/proc/loadavg').split(' ').slice(0, 3).join('  '),
            uptime: formatDuration(Number(readFile('/proc/uptime').split(' ')[0])),
        });
        this._scan(SCAN_COMMAND, (text) => {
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

    _updateGpu({ gpuPercent }) {
        const { clock, temperature, power, memoryUsed, memoryTotal } = this._sensors.gpu;
        const used = readSensor(memoryUsed);
        const total = readSensor(memoryTotal);
        this._gpu.setStats({
            usage: optional(gpuPercent, (percent) => `${percent}%`),
            clock: optional(readSensor(clock), (hertz) => `${(hertz / 1e9).toFixed(2)} GHz`),
            temperature: optional(readSensor(temperature), this._formatTemperature),
            power: optional(readSensor(power), (microwatts) => `${(microwatts / 1e6).toFixed(1)} W`),
            memory: used === null || total === null ? null : `${formatBytes(used)} of ${formatBytes(total)}`,
        });
        this._scan(GPU_SCAN_COMMAND, (text) => {
            const scan = parseGpuScan(text);
            const top = this._prevGpuScan ? topByGpu(this._prevGpuScan, scan, LIST_LENGTH) : [];
            if (top.length > 0) {
                this._gpu.setList(top.map(({ name, percent }) => ({ name, value: `${percent.toFixed(1)}%` })));
            }
            this._prevGpuScan = scan;
        });
    }

    _showGpuName() {
        if (this._sensors.gpu.slot) {
            this._run(['lspci', '-mm', '-s', this._sensors.gpu.slot], (text) => this._gpu.setSubtitle(parseGpuName(text)));
        }
    }

    _updateFan({ cpuTemperature, fanSpeeds }) {
        const mode = '/sys/firmware/acpi/platform_profile';
        const stats = { mode: GLib.file_test(mode, GLib.FileTest.EXISTS) ? readFile(mode).trim().replace(/^./, (c) => c.toUpperCase()) : null };
        this._sensors.fans.forEach((path, i) => {
            stats[path] = optional(fanSpeeds[i], (rpm) => `${rpm} RPM`);
        });
        this._fan.setStats(stats);

        const chips = [
            { name: 'Processor', value: cpuTemperature },
            { name: 'Graphics', value: this._sensors.gpu ? readSensor(this._sensors.gpu.temperature) : null },
        ];
        const show = (temperatures) => this._fan.setList(temperatures
            .filter(({ value }) => value !== null)
            .slice(0, LIST_LENGTH)
            .map(({ name, value }) => ({ name, value: this._formatTemperature(value) })));
        if (this._sensors.drives.length === 0) {
            show(chips);
            return;
        }
        // Drives can take tens of milliseconds to answer.
        this._scan(['grep', '-sH', '', ...this._sensors.drives], (text) => {
            const drives = text.trim().split('\n').filter(Boolean).map((line, i) => ({ name: `Drive ${i + 1}`, value: Number(line.split(':').at(-1)) }));
            show([...chips, ...drives]);
        });
    }

    _updateBattery({ battery }) {
        if (!battery) {
            return;
        }
        const { status, secondsLeft, watts, energy, full, healthPercent, cycles } = battery;
        this._battery.setStats({
            status: `${status}, ${battery.percent}%`,
            time: optional(secondsLeft, (seconds) => `${formatDuration(seconds)} ${status === 'Charging' ? 'until full' : 'left'}`),
            power: `${watts.toFixed(1)} W`,
            energy: `${energy.toFixed(1)} of ${full.toFixed(1)} Wh`,
            health: optional(healthPercent, (percent) => `${Math.round(percent)}%`),
            cycles: optional(cycles, String),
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
        this._scan(SCAN_COMMAND, (text) => {
            const top = topByMemory(parseProcessScan(text), LIST_LENGTH);
            this._ram.setList(top.map(({ name, memoryBytes }) => ({ name, value: formatBytes(memoryBytes) })));
        });
    }

    _updateDisk({ readPerSecond, writtenPerSecond }) {
        this._disk.setStats({ read: formatByteRate(readPerSecond), write: formatByteRate(writtenPerSecond) });
        this._disk.setList(parseMounts(readFile('/proc/self/mounts')).slice(0, LIST_LENGTH).map((path) => {
            const { used, free } = readFilesystem(path);
            const percent = Math.round(diskPercentFromSizes(used + free, free));
            return { name: path, value: `${formatBytes(used)} of ${formatBytes(used + free)} (${percent}%)` };
        }));
    }

    _updateNet({ netMap, isPhysical, rxPerSecond, txPerSecond }) {
        const physical = [...netMap].filter(([name]) => isPhysical(name));
        const interfaces = physical.map(([, counters]) => counters);
        const sum = (key) => interfaces.reduce((total, counters) => total + counters[key], 0);
        const format = this._settings.get_string('network-unit') === 'bits' ? formatBitRate : formatByteRate;
        this._net.setStats({
            down: format(rxPerSecond),
            up: format(txPerSecond),
            received: formatBytes(sum('rxBytes')),
            sent: formatBytes(sum('txBytes')),
        });
        this._showLinks(physical.map(([name]) => name));
    }

    async _showLinks(names) {
        if (this._linksPending) {
            return;
        }
        this._linksPending = true;
        const links = await readLinks(names, this._cancellable);
        this._linksPending = false;
        if (!this._cancellable.is_cancelled()) {
            this._net.setStats(describeLinks(links));
        }
    }

    _showAddresses() {
        this._run(['ip', '-j', '-4', 'addr'], (text) => {
            const isPhysical = (name) => isPhysicalInterface(name, hasDevice('net', name));
            const { local, virtual } = groupAddresses(JSON.parse(text), isPhysical, LIST_LENGTH);
            this._net.setList(local.length > 0 ? local : [{ name: 'Not connected', value: '' }]);
            this._net.setList(virtual, 1);
        });
    }

    // Only an outside server can tell the public address, so it is asked only
    // when the panel opens and the user hasn't turned this off.
    async _showPublicIp() {
        if (!this._settings.get_boolean('show-public-ip')) {
            this._net.setStats({ publicIp: null });
            return;
        }
        this._net.setStats({ publicIp: 'Checking…' });
        let publicIp = 'Unavailable';
        try {
            const message = Soup.Message.new('GET', PUBLIC_IP_URL);
            const body = await new Promise((resolve, reject) => {
                this._http.send_and_read_async(message, GLib.PRIORITY_DEFAULT, this._cancellable, (session, result) => {
                    try {
                        resolve(session.send_and_read_finish(result));
                    } catch (error) {
                        reject(error);
                    }
                });
            });
            const text = new TextDecoder().decode(body.toArray()).trim();
            if (message.status_code === Soup.Status.OK && Gio.InetAddress.new_from_string(text)) {
                publicIp = text;
            }
        } catch {
            // Being offline is normal, and shown as unavailable.
        }
        if (!this._cancellable.is_cancelled()) {
            this._net.setStats({ publicIp });
        }
    }

    _scan(command, onResult) {
        if (this._scanPending) {
            return;
        }
        this._scanPending = true;
        this._run(command, onResult, () => {
            this._scanPending = false;
        });
    }

    // Runs outside the Shell process so that slow reads never block the desktop.
    async _run(command, onResult, onDone = () => {}) {
        try {
            const process = Gio.Subprocess.new(command, Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_SILENCE);
            const stdout = await new Promise((resolve, reject) => {
                process.communicate_async(null, this._cancellable, (_process, result) => {
                    try {
                        resolve(process.communicate_finish(result)[1]);
                    } catch (error) {
                        reject(error);
                    }
                });
            });
            if (!this._cancellable.is_cancelled()) {
                onResult(new TextDecoder().decode(stdout.toArray()));
            }
        } catch (error) {
            if (!this._cancellable.is_cancelled()) {
                console.warn(`MonitorOverlay: ${command[0]} failed: ${error}`);
            }
        } finally {
            onDone();
        }
    }
}

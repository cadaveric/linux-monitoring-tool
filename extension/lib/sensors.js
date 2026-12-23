import GLib from 'gi://GLib';

import { listDirectory, readFile } from './files.js';

const HWMON = '/sys/class/hwmon';
const CPU_SENSORS = ['k10temp', 'zenpower', 'coretemp', 'cpu_thermal'];

const exists = (path) => GLib.file_test(path, GLib.FileTest.EXISTS);

function subdirectories(path) {
    return exists(path) ? listDirectory(path).sort().map((name) => `${path}/${name}`) : [];
}

function findGpu() {
    const device = subdirectories('/sys/class/drm').map((card) => `${card}/device`).find((path) => exists(`${path}/gpu_busy_percent`));
    if (!device) {
        return null;
    }
    const hwmon = subdirectories(`${device}/hwmon`)[0] ?? device;
    return {
        slot: readFile(`${device}/uevent`).match(/^PCI_SLOT_NAME=(.+)$/m)?.[1] ?? null,
        busy: `${device}/gpu_busy_percent`,
        memoryUsed: `${device}/mem_info_vram_used`,
        memoryTotal: `${device}/mem_info_vram_total`,
        temperature: `${hwmon}/temp1_input`,
        power: ['power1_input', 'power1_average'].map((name) => `${hwmon}/${name}`).find(exists) ?? `${hwmon}/power1_input`,
        clock: `${hwmon}/freq1_input`,
    };
}

function findBattery() {
    return subdirectories('/sys/class/power_supply').find((path) =>
        readFile(`${path}/type`).trim() === 'Battery' &&
        // Wireless mice and headsets also report batteries, with this scope.
        !(exists(`${path}/scope`) && readFile(`${path}/scope`).trim() === 'Device')) ?? null;
}

export function findSensors() {
    const chips = subdirectories(HWMON).map((path) => ({ path, name: readFile(`${path}/name`).trim() }));
    const cpu = chips.find(({ path, name }) => CPU_SENSORS.includes(name) && exists(`${path}/temp1_input`));
    const fans = chips.flatMap(({ path }) =>
        listDirectory(path).filter((name) => /^fan\d+_input$/.test(name)).sort().map((name) => `${path}/${name}`));
    const maxFanRpm = Math.max(0, ...fans.map((path) => path.replace(/_input$/, '_max')).filter(exists).map(readSensor));
    return {
        cpuTemperature: cpu ? `${cpu.path}/temp1_input` : null,
        fans,
        maxFanRpm: maxFanRpm || undefined,
        drives: chips.filter(({ name }) => name === 'nvme' || name === 'drivetemp').map(({ path }) => `${path}/temp1_input`),
        gpu: findGpu(),
        battery: findBattery(),
    };
}

// Sensors can disappear or refuse reads, for example around suspend.
export function readSensor(path) {
    try {
        const value = Number(readFile(path));
        return Number.isFinite(value) ? value : null;
    } catch {
        return null;
    }
}

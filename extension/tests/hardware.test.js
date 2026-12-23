import { parseBattery } from '../lib/batteryStats.js';
import { parseGpuName, parseGpuScan, topByGpu } from '../lib/gpuStats.js';
import { assertEqual, assertClose } from './assert.js';

const uevent = (fields) => Object.entries(fields).map(([key, value]) => `POWER_SUPPLY_${key}=${value}`).join('\n');
const energy = { CAPACITY: 71, ENERGY_FULL_DESIGN: 80e6, ENERGY_FULL: 60e6, ENERGY_NOW: 30e6, POWER_NOW: 10e6, CYCLE_COUNT: 25 };

const discharging = parseBattery(uevent({ STATUS: 'Discharging', ...energy }));
assertEqual(discharging.percent, 71, 'percent');
assertEqual(discharging.secondsLeft, 3 * 3600, 'time until empty');
assertEqual(discharging.healthPercent, 75, 'health compares full with design capacity');
assertEqual(discharging.cycles, 25, 'cycles');
assertEqual(parseBattery(uevent({ STATUS: 'Charging', ...energy, POWER_NOW: 15e6 })).secondsLeft, 2 * 3600, 'time until full');
assertEqual(parseBattery(uevent({ STATUS: 'Full', ...energy, POWER_NOW: 0 })).secondsLeft, null, 'no estimate without power flow');
assertEqual(parseBattery(uevent({ STATUS: 'Discharging', ...energy, POWER_NOW: 0 })).secondsLeft, null, 'zero draw does not divide by zero');

const charge = parseBattery(uevent({ STATUS: 'Discharging', CAPACITY: 50, VOLTAGE_NOW: 10e6, CHARGE_NOW: 2e6, CHARGE_FULL: 4e6, CURRENT_NOW: -1e6 }));
assertClose(charge.watts, 10, 0.01, 'watts from current and voltage, sign ignored');
assertClose(charge.energy, 20, 0.01, 'watt hours from charge');
assertEqual(charge.healthPercent, null, 'unknown design capacity');
assertEqual(charge.cycles, null, 'unknown cycles');

const client = (pid, fd, id, gfx, compute = 0) => [
    `/proc/${pid}/fdinfo/${fd}:drm-client-id:\t${id}`, `/proc/${pid}/fdinfo/${fd}:drm-pdev:\t0000:c2:00.0`,
    `/proc/${pid}/fdinfo/${fd}:drm-engine-gfx:\t${gfx} ns`, `/proc/${pid}/fdinfo/${fd}:drm-engine-compute:\t${compute} ns`,
    `/proc/${pid}/fdinfo/${fd}:drm-engine-capacity-gfx:\t2`,
].join('\n');
const names = '/proc/10/comm:game: two\n/proc/20/comm:shell';
const before = parseGpuScan(['100.00 5', names, client(10, 3, 1, 0), client(10, 4, 1, 0), client(10, 5, 2, 0), client(20, 3, 3, 0)].join('\n'));
const after = parseGpuScan(['102.00 5', names, client(10, 3, 1, 5e8, 1e8), client(10, 4, 1, 5e8, 1e8), client(10, 5, 2, 4e8), client(20, 3, 3, 2e8), client(20, 9, 4, 9e9)].join('\n'));
const top = topByGpu(before, after, 5);
assertEqual(top.length, 2, 'one entry per process');
assertEqual(top[0].name, 'game: two', 'name containing a colon');
assertClose(top[0].percent, 50, 0.01, 'clients summed, duplicate descriptors counted once');
assertClose(top[1].percent, 10, 0.01, 'a client without an earlier sample is ignored');
assertEqual(topByGpu(after, after, 5).length, 0, 'zero elapsed time gives no result');

assertEqual(parseGpuName('c2:00.0 "Display controller" "AMD [AMD/ATI]" "Krackan [Radeon 860M]" -rc2'), 'Radeon 860M', 'marketing name');
assertEqual(parseGpuName('00:02.0 "VGA" "Intel" "Plain name"'), 'Plain name', 'name without brackets');
assertEqual(parseGpuName(''), null, 'no output');

print('All hardware tests passed');

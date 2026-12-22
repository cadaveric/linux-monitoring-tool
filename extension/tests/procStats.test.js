import { parseCpuSnapshot, cpuPercentFromSnapshots, parseMemInfo, memPercentFromMemInfo } from '../lib/procStats.js';
import { assertEqual, assertClose } from './assert.js';

// /proc/stat "cpu" line: user nice system idle iowait irq softirq
const prevLine = 'cpu  100 0 50 850 0 0 0 0 0 0';
const currLine = 'cpu  120 0 60 870 0 0 0 0 0 0'; // +20 user, +10 system, +20 idle -> 30 busy / 50 total = 60%
const prev = parseCpuSnapshot(prevLine);
const curr = parseCpuSnapshot(currLine);
assertClose(cpuPercentFromSnapshots(prev, curr), 60, 0.01, 'cpu percent from deltas');

const meminfo = parseMemInfo('MemTotal:       16384000 kB\nMemAvailable:    4096000 kB\n');
assertEqual(meminfo.totalKb, 16384000, 'mem total');
assertEqual(meminfo.availableKb, 4096000, 'mem available');
assertClose(memPercentFromMemInfo(meminfo), 75, 0.01, 'mem percent used');

assertEqual(cpuPercentFromSnapshots(prev, prev), 0, 'identical snapshots (zero elapsed ticks) do not divide by zero');

const missingKeysMeminfo = parseMemInfo('SomeOtherKey: 123 kB\n');
assertEqual(missingKeysMeminfo.totalKb, 0, 'missing MemTotal defaults to 0');
assertEqual(memPercentFromMemInfo(missingKeysMeminfo), 0, 'zero mem total does not divide by zero or return NaN');

print('All procStats tests passed');

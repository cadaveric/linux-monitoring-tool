import { parseCpuSnapshot } from './procStats.js';

export const SCAN_COMMAND = [
    'sh', '-c',
    'getconf PAGESIZE; head -n1 /proc/stat; grep -E "^(model name|cpu MHz)" /proc/cpuinfo; cat /proc/[0-9]*/stat 2>/dev/null',
];

export function parseProcessScan(text) {
    const lines = text.split('\n');
    const pageSize = Number(lines[0]);
    const cpuTotal = parseCpuSnapshot(lines[1]).total;
    const processes = new Map();
    for (const line of lines.slice(2)) {
        // The name may itself contain spaces and parentheses.
        const nameEnd = line.lastIndexOf(')');
        const match = line.slice(0, nameEnd).match(/^(\d+) \((.*)$/);
        if (nameEnd < 0 || !match) {
            continue;
        }
        const fields = line.slice(nameEnd + 2).split(' ').map(Number);
        processes.set(Number(match[1]), {
            name: match[2],
            startTime: fields[19],
            cpuTicks: fields[11] + fields[12],
            memoryBytes: fields[21] * pageSize,
        });
    }
    return { cpuTotal, processes };
}

export function topByCpu(prev, curr, count) {
    const totalDelta = curr.cpuTotal - prev.cpuTotal;
    if (totalDelta <= 0) {
        return [];
    }
    const usage = [];
    for (const [pid, process] of curr.processes) {
        const before = prev.processes.get(pid);
        if (before?.startTime === process.startTime) {
            usage.push({ name: process.name, percent: 100 * (process.cpuTicks - before.cpuTicks) / totalDelta });
        }
    }
    return usage.sort((a, b) => b.percent - a.percent).slice(0, count);
}

export function topByMemory(scan, count) {
    return [...scan.processes.values()].sort((a, b) => b.memoryBytes - a.memoryBytes).slice(0, count);
}

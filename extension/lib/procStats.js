export function parseCpuSnapshot(procStatFirstLine) {
    const fields = procStatFirstLine.trim().split(/\s+/).slice(1).map(Number);
    const total = fields.slice(0, 7).reduce((sum, value) => sum + value, 0);
    const idle = fields[3];
    return { idle, total };
}

export function cpuPercentFromSnapshots(prev, curr) {
    const totalDelta = curr.total - prev.total;
    if (totalDelta === 0) {
        return 0;
    }
    const idleDelta = curr.idle - prev.idle;
    return 100 * (1 - idleDelta / totalDelta);
}

export function parseMemInfo(procMeminfoText) {
    const totalMatch = procMeminfoText.match(/^MemTotal:\s*(\d+)\s*kB/m);
    const availableMatch = procMeminfoText.match(/^MemAvailable:\s*(\d+)\s*kB/m);
    return {
        totalKb: totalMatch ? Number(totalMatch[1]) : 0,
        availableKb: availableMatch ? Number(availableMatch[1]) : 0,
    };
}

export function memPercentFromMemInfo(meminfo) {
    if (meminfo.totalKb === 0) {
        return 0;
    }
    return 100 * (1 - meminfo.availableKb / meminfo.totalKb);
}

export function parseCoreSnapshots(procStatText) {
    return procStatText.split('\n').filter((line) => /^cpu\d+ /.test(line)).map(parseCpuSnapshot);
}

export function parseCpuInfo(cpuInfoText) {
    const model = cpuInfoText.match(/^model name\s*:\s*(.+)$/m)?.[1] ?? null;
    const speeds = [...cpuInfoText.matchAll(/^cpu MHz\s*:\s*([\d.]+)/gm)].map((match) => Number(match[1]));
    const averageMhz = speeds.length > 0 ? speeds.reduce((sum, mhz) => sum + mhz, 0) / speeds.length : null;
    return { model, averageMhz };
}

export function parseMemDetails(procMeminfoText) {
    const bytes = (key) => Number(procMeminfoText.match(new RegExp(`^${key}:\\s*(\\d+)`, 'm'))?.[1] ?? 0) * 1024;
    return {
        total: bytes('MemTotal'),
        available: bytes('MemAvailable'),
        cached: bytes('Cached') + bytes('Buffers') + bytes('SReclaimable'),
        swapTotal: bytes('SwapTotal'),
        swapFree: bytes('SwapFree'),
    };
}

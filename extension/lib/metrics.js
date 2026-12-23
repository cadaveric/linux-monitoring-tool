export const METRICS = {
    cpu: { label: 'CPU', name: 'Processor' },
    gpu: { label: 'GPU', name: 'Graphics' },
    ram: { label: 'RAM', name: 'Memory' },
    disk: { label: 'DISK', name: 'Disk' },
    net: { label: 'NET', name: 'Network' },
    fan: { label: 'FAN', name: 'Fans' },
    battery: { label: 'BAT', name: 'Battery' },
};

export function completeOrder(order) {
    const known = [...new Set(order)].filter((key) => key in METRICS);
    return [...known, ...Object.keys(METRICS).filter((key) => !known.includes(key))];
}

export function moveMetric(order, key, offset) {
    const result = [...order];
    const from = result.indexOf(key);
    const to = from + offset;
    if (from >= 0 && to >= 0 && to < result.length) {
        [result[from], result[to]] = [result[to], result[from]];
    }
    return result;
}

export function parseHexColor(hex) {
    const digits = hex.match(/^#([0-9a-f]{6})$/i)?.[1];
    return digits ? [0, 2, 4].map((i) => parseInt(digits.slice(i, i + 2), 16)) : [128, 128, 128];
}

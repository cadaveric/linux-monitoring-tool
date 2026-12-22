export function parseNetDev(procNetDevText) {
    const lines = procNetDevText.split('\n').slice(2);
    const result = new Map();
    for (const line of lines) {
        if (!line.trim()) {
            continue;
        }
        const [rawName, rest] = line.split(':');
        const name = rawName.trim();
        const fields = rest.trim().split(/\s+/).map(Number);
        if (fields.length < 9) {
            continue;
        }
        result.set(name, { rxBytes: fields[0], txBytes: fields[8] });
    }
    return result;
}

export function combinedThroughputBytes(prevMap, currMap, isPhysicalFn) {
    let rxBytesDelta = 0;
    let txBytesDelta = 0;
    for (const [name, curr] of currMap) {
        const prev = prevMap.get(name);
        if (!prev || !isPhysicalFn(name)) {
            continue;
        }
        rxBytesDelta += Math.max(0, curr.rxBytes - prev.rxBytes);
        txBytesDelta += Math.max(0, curr.txBytes - prev.txBytes);
    }
    return { rxBytesDelta, txBytesDelta };
}

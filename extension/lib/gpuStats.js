export const GPU_SCAN_COMMAND = [
    'sh', '-c',
    'cat /proc/uptime; grep -sH "" /proc/[0-9]*/comm; find /proc/[0-9]*/fdinfo -type f -exec grep -sHE "^drm-(client-id|pdev|engine-)" {} + 2>/dev/null',
];

export function parseGpuScan(text) {
    const names = new Map();
    const files = new Map();
    for (const line of text.split('\n')) {
        const comm = line.match(/^\/proc\/(\d+)\/comm:(.*)$/);
        if (comm) {
            names.set(comm[1], comm[2]);
            continue;
        }
        const info = line.match(/^(\/proc\/(\d+)\/fdinfo\/\d+):drm-([\w-]+):\s*(.*)$/);
        if (!info) {
            continue;
        }
        const [, path, pid, key, value] = info;
        if (!files.has(path)) {
            files.set(path, { pid, device: '', client: '', busyNs: 0 });
        }
        const file = files.get(path);
        if (key === 'pdev') {
            file.device = value;
        } else if (key === 'client-id') {
            file.client = value;
        } else if (value.endsWith(' ns')) {
            file.busyNs += parseInt(value, 10);
        }
    }

    // One client can be open through several file descriptors and processes.
    const clients = new Map();
    for (const { pid, device, client, busyNs } of files.values()) {
        const id = `${device}/${client}`;
        if (!clients.has(id)) {
            clients.set(id, { pid, name: names.get(pid) ?? pid, busyNs });
        }
    }
    return { seconds: parseFloat(text), clients };
}

export function topByGpu(prev, curr, count) {
    const elapsedNs = (curr.seconds - prev.seconds) * 1e9;
    if (elapsedNs <= 0) {
        return [];
    }
    const usage = new Map();
    for (const [id, { pid, name, busyNs }] of curr.clients) {
        const before = prev.clients.get(id);
        if (before) {
            const entry = usage.get(pid) ?? { name, percent: 0 };
            entry.percent += 100 * Math.max(0, busyNs - before.busyNs) / elapsedNs;
            usage.set(pid, entry);
        }
    }
    return [...usage.values()].sort((a, b) => b.percent - a.percent).slice(0, count);
}

export function parseGpuName(lspciText) {
    const device = lspciText.match(/^\S+ "[^"]*" "[^"]*" "([^"]*)"/)?.[1];
    return device?.match(/\[(.+)\]/)?.[1] ?? device ?? null;
}

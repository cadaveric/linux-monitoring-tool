import { formatBitRate } from './rateFormatter.js';

// Takes /sys/class/net/<name>/speed, in Mbit/s. The kernel reports -1 when it doesn't know.
export function parseWiredSpeed(text) {
    const megabits = parseInt(text, 10);
    return megabits > 0 ? megabits * 1000 : null;
}

export function describeLinks(links) {
    const join = (isWifi, key, format) => links
        .filter((link) => link.isWifi === isWifi && link[key] > 0)
        .map((link) => format(link[key]))
        .join(', ') || null;
    const formatSpeed = (kilobits) => formatBitRate(kilobits * 125);
    return {
        signal: join(true, 'signal', (percent) => `${percent}%`),
        wifiSpeed: join(true, 'speed', formatSpeed),
        wiredSpeed: join(false, 'speed', formatSpeed),
    };
}

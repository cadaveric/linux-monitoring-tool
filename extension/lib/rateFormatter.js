export function bytesPerSecond(byteDelta, elapsedMicroseconds) {
    if (elapsedMicroseconds <= 0) {
        return 0;
    }
    return byteDelta / (elapsedMicroseconds / 1e6);
}

export function formatByteRate(bytesPerSec) {
    if (bytesPerSec < 1024) {
        return `${Math.round(bytesPerSec)} B/s`;
    }
    if (bytesPerSec < 1024 * 1024) {
        return `${(bytesPerSec / 1024).toFixed(1)} KB/s`;
    }
    return `${(bytesPerSec / (1024 * 1024)).toFixed(1)} MB/s`;
}

export function formatBytes(bytes) {
    const units = ['B', 'KB', 'MB', 'GB', 'TB'];
    let value = bytes;
    let unit = 0;
    while (value >= 1024 && unit < units.length - 1) {
        value /= 1024;
        unit++;
    }
    return `${unit === 0 || value >= 100 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`;
}

export function formatDuration(seconds) {
    const days = Math.floor(seconds / 86400);
    const hours = Math.floor(seconds / 3600) % 24;
    const minutes = Math.floor(seconds / 60) % 60;
    return [days && `${days} d`, (days || hours) && `${hours} h`, `${minutes} min`].filter(Boolean).join(' ');
}

export function formatBitRate(bytesPerSec) {
    const units = ['bps', 'kbps', 'Mbps', 'Gbps'];
    let value = bytesPerSec * 8;
    let unit = 0;
    while (value >= 1000 && unit < units.length - 1) {
        value /= 1000;
        unit++;
    }
    return `${unit === 0 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`;
}

export function formatTemperature(millidegrees, unit) {
    const celsius = millidegrees / 1000;
    return unit === 'fahrenheit' ? `${Math.round(celsius * 9 / 5 + 32)} °F` : `${Math.round(celsius)} °C`;
}

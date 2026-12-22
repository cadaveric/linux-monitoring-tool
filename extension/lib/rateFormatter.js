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

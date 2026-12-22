export function formatByteRate(bytesPerSec) {
    if (bytesPerSec < 1024) {
        return `${Math.round(bytesPerSec)} B/s`;
    }
    if (bytesPerSec < 1024 * 1024) {
        return `${(bytesPerSec / 1024).toFixed(1)} KB/s`;
    }
    return `${(bytesPerSec / (1024 * 1024)).toFixed(1)} MB/s`;
}

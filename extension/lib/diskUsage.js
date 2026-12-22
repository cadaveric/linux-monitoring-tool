export function diskPercentFromSizes(totalBytes, freeBytes) {
    if (totalBytes === 0) {
        return 0;
    }
    return 100 * (1 - freeBytes / totalBytes);
}

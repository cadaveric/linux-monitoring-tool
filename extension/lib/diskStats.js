const SECTOR_BYTES = 512; // /proc/diskstats always counts 512-byte sectors, whatever the drive uses.

export function parseDiskTotals(diskstatsText, isPhysicalDisk) {
    let readBytes = 0;
    let writtenBytes = 0;
    for (const line of diskstatsText.split('\n')) {
        const fields = line.trim().split(/\s+/);
        if (fields.length < 10 || !isPhysicalDisk(fields[2])) {
            continue;
        }
        readBytes += Number(fields[5]) * SECTOR_BYTES;
        writtenBytes += Number(fields[9]) * SECTOR_BYTES;
    }
    return { readBytes, writtenBytes };
}

export function parseMounts(mountsText) {
    const mountsBySource = new Map();
    for (const line of mountsText.split('\n')) {
        const [source, path, type] = line.split(' ');
        const isDrive = source.startsWith('/dev/') && !source.startsWith('/dev/loop') && !type.startsWith('fuse.portal');
        if (isDrive && !mountsBySource.has(source)) {
            mountsBySource.set(source, path.replace(/\\(\d{3})/g, (_, octal) => String.fromCharCode(parseInt(octal, 8))));
        }
    }
    return [...mountsBySource.values()];
}

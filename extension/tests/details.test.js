import { parseCoreSnapshots, parseCpuInfo, parseMemDetails } from '../lib/procStats.js';
import { parseProcessScan, topByCpu, topByMemory } from '../lib/processStats.js';
import { diskBytesSince, parseDiskStats, parseMounts } from '../lib/diskStats.js';
import { formatBytes, formatDuration } from '../lib/rateFormatter.js';
import { assertEqual, assertClose } from './assert.js';

const cores = parseCoreSnapshots('cpu  9 0 0 9 0 0 0\ncpu0 1 0 0 3 0 0 0\ncpu1 2 0 0 6 0 0 0\nintr 5\n');
assertEqual(cores.length, 2, 'aggregate cpu line and other lines excluded');
assertEqual(cores[1].total, 8, 'core total');

const info = parseCpuInfo('model name\t: Test CPU\ncpu MHz\t\t: 1000.0\nmodel name\t: Test CPU\ncpu MHz\t\t: 3000.0\n');
assertEqual(info.model, 'Test CPU', 'cpu model');
assertEqual(info.averageMhz, 2000, 'average speed');
assertEqual(parseCpuInfo('').averageMhz, null, 'missing speed is null');

const mem = parseMemDetails('MemTotal: 100 kB\nCached: 10 kB\nSwapCached: 99 kB\nBuffers: 5 kB\n');
assertEqual(mem.cached, 15 * 1024, 'SwapCached is not counted as Cached');
assertEqual(mem.swapTotal, 0, 'missing swap is 0');

const stat = (pid, name, start, utime, stime, rss) =>
    `${pid} (${name}) S 1 1 1 0 -1 0 0 0 0 0 ${utime} ${stime} 0 0 20 0 1 0 ${start} 999 ${rss} 0`;
const scan = (cpu, ...lines) => parseProcessScan(['4096', `cpu ${cpu} 0 0 0 0 0 0`, 'cpu MHz : 1', ...lines, ''].join('\n'));
const before = scan(1000, stat(1, 'idle', 5, 10, 0, 1), stat(2, 'odd) (name', 5, 10, 10, 50), stat(3, 'old', 5, 0, 0, 1));
const after = scan(1200, stat(1, 'idle', 5, 10, 0, 1), stat(2, 'odd) (name', 5, 40, 30, 50), stat(3, 'reused', 9, 99, 0, 1));
const top = topByCpu(before, after, 5);
assertEqual(top.length, 2, 'a reused pid is not compared with the old process');
assertEqual(top[0].name, 'odd) (name', 'name with parentheses');
assertClose(top[0].percent, 25, 0.01, 'share of total cpu time');
assertEqual(topByCpu(after, after, 5).length, 0, 'zero elapsed time gives no result');
assertEqual(topByMemory(after, 1)[0].memoryBytes, 50 * 4096, 'resident pages to bytes');

const diskstats = (name, read, written) => ` 259 0 ${name} 1 0 ${read} 0 1 0 ${written} 0`;
const parseDisks = (...lines) => parseDiskStats(lines.join('\n'), (name) => !name.includes('p1'));
const diskBefore = parseDisks(diskstats('nvme0n1', 10, 20), diskstats('nvme0n1p1', 10, 20), diskstats('sda', 900, 900));
const diskAfter = parseDisks(diskstats('nvme0n1', 12, 24), diskstats('nvme0n1p1', 12, 24), diskstats('sda', 0, 0), diskstats('sdb', 5000, 5000));
assertEqual(diskBefore.size, 2, 'partitions not double counted');
const diskDelta = diskBytesSince(diskBefore, diskAfter);
assertEqual(diskDelta.readBytes, 1024, 'read since last sample, newly plugged and reset drives ignored');
assertEqual(diskDelta.writtenBytes, 2048, 'written since last sample');

const mounts = parseMounts('/dev/sda1 / ext4 rw 0 0\n/dev/sda1 /bind ext4 rw 0 0\n/dev/loop1 /snap squashfs ro 0 0\nproc /proc proc rw 0 0\n/dev/sdb1 /media/My\\040Disk ext4 rw 0 0\n');
assertEqual(mounts.join('|'), '/|/media/My Disk', 'real drives once each, escapes decoded');

assertEqual(formatBytes(0), '0 B', 'zero bytes');
assertEqual(formatBytes(1536), '1.5 KB', 'KB');
assertEqual(formatBytes(915 * 1024 ** 3), '915 GB', 'large values have no decimals');
assertEqual(formatDuration(90061), '1 d 1 h 1 min', 'days');
assertEqual(formatDuration(59), '0 min', 'under a minute');

print('All details tests passed');

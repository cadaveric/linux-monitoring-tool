import { parseNetDev, combinedThroughputBytes } from '../lib/netStats.js';
import { isPhysicalInterface } from '../lib/netFilter.js';
import { assertEqual } from './assert.js';

const sample = (eth0rx, eth0tx, dockerrx, dockertx) => `Inter-|   Receive                                                |  Transmit
 face |bytes    packets errs drop fifo frame compressed multicast|bytes    packets errs drop fifo colls carrier compressed
    lo:  100   1    0    0    0     0          0         0      100    1    0    0    0     0       0          0
  eth0: ${eth0rx}   5    0    0    0     0          0         0   ${eth0tx}    5    0    0    0     0       0          0
docker0: ${dockerrx}   2    0    0    0     0          0         0   ${dockertx}    2    0    0    0     0       0          0
`;

const prev = parseNetDev(sample(1000, 500, 9000, 9000));
const curr = parseNetDev(sample(3000, 1500, 19000, 19000)); // eth0 +2000rx/+1000tx, docker0 +10000/+10000 (must be excluded)
assertEqual(prev.get('eth0').rxBytes, 1000, 'prev eth0 rx parsed');
assertEqual(curr.get('eth0').txBytes, 1500, 'curr eth0 tx parsed');

const hasDevice = (name) => name === 'eth0';
const isPhysical = (name) => isPhysicalInterface(name, hasDevice(name));
const delta = combinedThroughputBytes(prev, curr, isPhysical);
assertEqual(delta.rxBytesDelta, 2000, 'only eth0 rx counted, docker0 excluded');
assertEqual(delta.txBytesDelta, 1000, 'only eth0 tx counted, docker0 excluded');

print('All netStats tests passed');

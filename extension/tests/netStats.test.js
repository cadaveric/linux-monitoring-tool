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

// A host with a VPN tunnel and Docker bridge/veth interfaces alongside a
// real Wi-Fi interface must count only the real interface, with no
// double-counting of VPN/bridge traffic that mirrors the underlying NIC.
const mixedSample = (wlan0rx, wlan0tx) => `Inter-|   Receive                                                |  Transmit
 face |bytes    packets errs drop fifo frame compressed multicast|bytes    packets errs drop fifo colls carrier compressed
    lo:  100   1    0    0    0     0          0         0      100    1    0    0    0     0       0          0
 wlan0: ${wlan0rx}   5    0    0    0     0          0         0   ${wlan0tx}    5    0    0    0     0       0          0
   wg0: 5000   3    0    0    0     0          0         0   5000    3    0    0    0     0       0          0
  tun0: 4000   3    0    0    0     0          0         0   4000    3    0    0    0     0       0          0
veth1234: 3000   3    0    0    0     0          0         0   3000    3    0    0    0     0       0          0
br-abc: 2000   3    0    0    0     0          0         0   2000    3    0    0    0     0       0          0
`;
const prevMixed = parseNetDev(mixedSample(1000, 500));
const currMixed = parseNetDev(mixedSample(1800, 900));
const hasDeviceMixed = (name) => name === 'wlan0';
const isPhysicalMixed = (name) => isPhysicalInterface(name, hasDeviceMixed(name));
const mixedDelta = combinedThroughputBytes(prevMixed, currMixed, isPhysicalMixed);
assertEqual(mixedDelta.rxBytesDelta, 800, 'only real wlan0 rx counted; wg0/tun0/veth/bridge excluded');
assertEqual(mixedDelta.txBytesDelta, 400, 'only real wlan0 tx counted; wg0/tun0/veth/bridge excluded');

// A counter reset (device re-initialized, counter wraps or restarts below
// the previous sample) must contribute 0, not a negative delta.
const resetPrev = parseNetDev(sample(5000, 5000, 0, 0));
const resetCurr = parseNetDev(sample(200, 300, 0, 0));
const resetDelta = combinedThroughputBytes(resetPrev, resetCurr, isPhysical);
assertEqual(resetDelta.rxBytesDelta, 0, 'counter reset (curr < prev) contributes 0, not negative');
assertEqual(resetDelta.txBytesDelta, 0, 'counter reset (curr < prev) contributes 0, not negative');

// An interface present in curr but absent from prev (just came up) is
// skipped for this tick rather than producing a bogus full-value delta.
const newIfaceCurr = new Map(curr);
newIfaceCurr.set('wlan1', { rxBytes: 9999, txBytes: 9999 });
const newIfaceDelta = combinedThroughputBytes(prev, newIfaceCurr, (name) => isPhysicalInterface(name, name === 'eth0' || name === 'wlan1'));
assertEqual(newIfaceDelta.rxBytesDelta, 2000, 'interface missing from prev sample is skipped, not counted');

// A short line (fewer than 16 data columns) must not produce a NaN/undefined
// txBytes that then poisons every downstream delta and sparkline sample.
const shortLineResult = parseNetDev(`Inter-|   Receive                                                |  Transmit
 face |bytes    packets errs drop fifo frame compressed multicast|bytes    packets errs drop fifo colls carrier compressed
 short: 100   5    0
  eth0: 100   5    0    0    0     0          0         0   50    5    0    0    0     0       0          0
`);
assertEqual(shortLineResult.has('short'), false, 'a line with too few fields to contain txBytes is skipped, not stored as NaN');
assertEqual(shortLineResult.get('eth0').txBytes, 50, 'well-formed lines after a short one still parse correctly');

print('All netStats tests passed');

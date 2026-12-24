import { describeLinks, parseWiredSpeed } from '../lib/linkStats.js';
import { assertEqual } from './assert.js';

assertEqual(parseWiredSpeed('1000\n'), 1000000, 'wired speed in kbit/s');
assertEqual(parseWiredSpeed('-1\n'), null, 'unknown wired speed');
assertEqual(parseWiredSpeed(''), null, 'empty wired speed');

const show = (links) => {
    const { signal, wifiSpeed, wiredSpeed } = describeLinks(links);
    return `${signal}|${wifiSpeed}|${wiredSpeed}`;
};
const wifi = { isWifi: true, signal: 65, speed: 130000 };
const wired = { isWifi: false, speed: 1000000 };
assertEqual(show([wifi]), '65%|130.0 Mbps|null', 'Wi-Fi only');
assertEqual(show([wired]), 'null|null|1.0 Gbps', 'wired only');
assertEqual(show([wifi, wired]), '65%|130.0 Mbps|1.0 Gbps', 'both at once');
assertEqual(show([wired, { isWifi: false, speed: 2500000 }]), 'null|null|1.0 Gbps, 2.5 Gbps', 'two wired links');
assertEqual(show([{ isWifi: true, signal: 40, speed: 0 }]), '40%|null|null', 'unknown Wi-Fi speed');
assertEqual(show([{ isWifi: true }, { isWifi: false, speed: null }]), 'null|null|null', 'disconnected');
assertEqual(show([]), 'null|null|null', 'no interfaces');

print('All linkStats tests passed');

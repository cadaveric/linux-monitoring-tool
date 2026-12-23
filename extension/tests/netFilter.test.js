import { groupAddresses, isPhysicalInterface } from '../lib/netFilter.js';
import { assertEqual } from './assert.js';

assertEqual(isPhysicalInterface('lo', false), false, 'loopback excluded');
assertEqual(isPhysicalInterface('docker0', false), false, 'docker bridge excluded');
assertEqual(isPhysicalInterface('veth1234', false), false, 'veth excluded');
assertEqual(isPhysicalInterface('wg0', false), false, 'wireguard excluded');
assertEqual(isPhysicalInterface('br-abc123', false), false, 'bridge excluded');
assertEqual(isPhysicalInterface('eth0', true), true, 'ethernet with device included');
assertEqual(isPhysicalInterface('wlan0', true), true, 'wifi with device included');
assertEqual(isPhysicalInterface('enp3s0', false), true, 'physical prefix included even without device flag');

const address = (ifname, ...locals) => ({ ifname, addr_info: locals.map((local) => ({ local })) });
const show = (lines) => lines.map(({ name, value }) => `${name}=${value}`).join('|');
const physical = (name) => isPhysicalInterface(name, false);
const { local, virtual } = groupAddresses([
    address('lo', '127.0.0.1'), address('wlp1s0', '192.168.1.5', '192.168.1.6'), address('enp3s0'), {},
    address('docker0', '172.17.0.1'), address('wg0', '10.0.0.2'), address('custom', '10.9.0.1'),
], physical, 5);
assertEqual(show(local), 'Wi-Fi (wlp1s0)=192.168.1.5|Wi-Fi (wlp1s0)=192.168.1.6', 'private addresses, unconnected left out');
assertEqual(show(virtual), 'Docker (docker0)=172.17.0.1|VPN (wg0)=10.0.0.2|custom=10.9.0.1', 'virtual addresses');
const bridges = Array.from({ length: 7 }, (_, i) => address(`br-${i}`, `172.18.0.${i}`));
const many = groupAddresses(bridges, physical, 5).virtual;
assertEqual(many.length, 5, 'long lists are limited');
assertEqual(many[4].name, '3 more', 'and say how many are left out');
assertEqual(groupAddresses(bridges.slice(0, 5), physical, 5).virtual[4].value, '172.18.0.4', 'a list that fits is complete');

print('All netFilter tests passed');

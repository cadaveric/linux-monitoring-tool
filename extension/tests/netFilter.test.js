import { isPhysicalInterface } from '../lib/netFilter.js';
import { assertEqual } from './assert.js';

assertEqual(isPhysicalInterface('lo', false), false, 'loopback excluded');
assertEqual(isPhysicalInterface('docker0', false), false, 'docker bridge excluded');
assertEqual(isPhysicalInterface('veth1234', false), false, 'veth excluded');
assertEqual(isPhysicalInterface('wg0', false), false, 'wireguard excluded');
assertEqual(isPhysicalInterface('br-abc123', false), false, 'bridge excluded');
assertEqual(isPhysicalInterface('eth0', true), true, 'ethernet with device included');
assertEqual(isPhysicalInterface('wlan0', true), true, 'wifi with device included');
assertEqual(isPhysicalInterface('enp3s0', false), true, 'physical prefix included even without device flag');

print('All netFilter tests passed');

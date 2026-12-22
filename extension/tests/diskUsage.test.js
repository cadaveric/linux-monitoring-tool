import { diskPercentFromSizes } from '../lib/diskUsage.js';
import { assertEqual } from './assert.js';

assertEqual(diskPercentFromSizes(1000, 250), 75, 'normal usage percent');
assertEqual(diskPercentFromSizes(0, 0), 0, 'zero total size does not throw or divide by zero');

print('All diskUsage tests passed');

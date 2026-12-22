import { formatByteRate } from '../lib/rateFormatter.js';
import { assertEqual } from './assert.js';

assertEqual(formatByteRate(500), '500 B/s', 'bytes range');
assertEqual(formatByteRate(2048), '2.0 KB/s', 'KB range');
assertEqual(formatByteRate(5 * 1024 * 1024), '5.0 MB/s', 'MB range');

print('All rateFormatter tests passed');

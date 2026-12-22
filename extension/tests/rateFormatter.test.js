import { formatByteRate, bytesPerSecond } from '../lib/rateFormatter.js';
import { assertEqual, assertClose } from './assert.js';

assertEqual(formatByteRate(500), '500 B/s', 'bytes range');
assertEqual(formatByteRate(2048), '2.0 KB/s', 'KB range');
assertEqual(formatByteRate(5 * 1024 * 1024), '5.0 MB/s', 'MB range');

assertEqual(formatByteRate(1023), '1023 B/s', 'just under the KB boundary stays in B/s');
assertEqual(formatByteRate(1024), '1.0 KB/s', 'exactly at the KB boundary switches to KB/s');
assertEqual(formatByteRate(1024 * 1024 - 1), '1024.0 KB/s', 'just under the MB boundary stays in KB/s');
assertEqual(formatByteRate(1024 * 1024), '1.0 MB/s', 'exactly at the MB boundary switches to MB/s');
assertEqual(formatByteRate(0), '0 B/s', 'zero rate');

// Real elapsed time (not an assumed fixed tick interval) must drive the
// rate, so a delayed or suspend-spanning tick doesn't report a phantom
// spike — e.g. the same byte delta over a longer gap is a lower rate.
assertClose(bytesPerSecond(2000, 1_000_000), 2000, 0.01, 'exactly 1 second elapsed: delta is the rate');
assertClose(bytesPerSecond(2000, 2_000_000), 1000, 0.01, 'delayed tick (2s elapsed): half the naive rate');
assertEqual(bytesPerSecond(100, 0), 0, 'zero or negative elapsed time does not divide by zero');
assertEqual(bytesPerSecond(100, -5), 0, 'negative elapsed time (clock anomaly) does not produce a bogus rate');

print('All rateFormatter tests passed');

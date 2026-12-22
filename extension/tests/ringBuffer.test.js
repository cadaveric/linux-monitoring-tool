import { RingBuffer } from '../lib/ringBuffer.js';
import { assertEqual } from './assert.js';

const buf = new RingBuffer(3);
buf.push(1); buf.push(2);
assertEqual(JSON.stringify(buf.toArray()), JSON.stringify([1, 2]), 'under capacity keeps insertion order');
buf.push(3); buf.push(4);
assertEqual(JSON.stringify(buf.toArray()), JSON.stringify([2, 3, 4]), 'over capacity drops oldest');

print('All ringBuffer tests passed');

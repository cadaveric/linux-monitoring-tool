import { METRICS, completeOrder, moveMetric, parseHexColor } from '../lib/metrics.js';
import { formatBitRate, formatTemperature } from '../lib/rateFormatter.js';
import { assertEqual } from './assert.js';

assertEqual(completeOrder(['net', 'cpu', 'net', 'bogus']).join(), 'net,cpu,gpu,ram,disk,fan,battery', 'duplicates and unknown keys dropped, missing ones added');
assertEqual(completeOrder([]).join(), Object.keys(METRICS).join(), 'empty order gives the default');
assertEqual(moveMetric(['a', 'b', 'c'], 'c', -1).join(), 'a,c,b', 'moved up');
assertEqual(moveMetric(['a', 'b'], 'a', -1).join(), 'a,b', 'first cannot move up');
assertEqual(moveMetric(['a', 'b'], 'b', 1).join(), 'a,b', 'last cannot move down');
assertEqual(parseHexColor('#1c1C20').join(), '28,28,32', 'hex color');
assertEqual(parseHexColor('red; height: 0').join(), '128,128,128', 'invalid color never reaches the stylesheet');

assertEqual(formatBitRate(100), '800 bps', 'bits');
assertEqual(formatBitRate(125000), '1.0 Mbps', 'bit rates use factors of 1000');
assertEqual(formatTemperature(37000, 'celsius'), '37 °C', 'celsius');
assertEqual(formatTemperature(100000, 'fahrenheit'), '212 °F', 'fahrenheit');

print('All settings tests passed');

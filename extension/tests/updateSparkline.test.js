import { updateSparkline } from '../lib/widget.js';
import { RingBuffer } from '../lib/ringBuffer.js';
import { assertEqual } from './assert.js';

function makeRow() {
    return {
        history: new RingBuffer(5),
        valueLabel: { text: null, set_text(t) { this.text = t; } },
        sparkline: { repaints: 0, queue_repaint() { this.repaints++; } },
    };
}

const row = makeRow();
updateSparkline(row, 42);
assertEqual(row.history.toArray().length, 1, 'finite value pushed to history');
assertEqual(row.valueLabel.text, '42%', 'label shows rounded percentage by default');
assertEqual(row.sparkline.repaints, 1, 'sparkline repaint requested');

updateSparkline(row, NaN);
assertEqual(row.history.toArray().length, 1, 'NaN is dropped, not pushed to history');
assertEqual(row.sparkline.repaints, 1, 'no repaint requested for a dropped value');

updateSparkline(row, Infinity);
assertEqual(row.history.toArray().length, 1, 'Infinity is dropped, not pushed to history');

updateSparkline(row, 2048, '2.0 KB/s');
assertEqual(row.valueLabel.text, '2.0 KB/s', 'explicit text overrides the percentage');

print('All updateSparkline tests passed');

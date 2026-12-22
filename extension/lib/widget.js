import St from 'gi://St';
import Clutter from 'gi://Clutter';
import Cairo from 'cairo';
import { RingBuffer } from './ringBuffer.js';

const SPARKLINE_CAPACITY = 60;
const SPARKLINE_WIDTH = 48;
const SPARKLINE_HEIGHT = 16;

export function buildMetricRow(label) {
    const actor = new St.BoxLayout({ vertical: false, style_class: 'monitor-overlay-row' });

    const labelWidget = new St.Label({
        text: label,
        style_class: 'monitor-overlay-label',
        y_align: Clutter.ActorAlign.CENTER,
    });
    const valueLabel = new St.Label({
        text: '--',
        style_class: 'monitor-overlay-value',
        y_align: Clutter.ActorAlign.CENTER,
    });
    const sparkline = new St.DrawingArea({ width: SPARKLINE_WIDTH, height: SPARKLINE_HEIGHT });
    const history = new RingBuffer(SPARKLINE_CAPACITY);

    sparkline.connect('repaint', (area) => {
        const cr = area.get_context();
        const [width, height] = area.get_surface_size();
        const values = history.toArray();

        cr.setSourceRGBA(0.62, 0.85, 1.0, 0.9);
        cr.setLineWidth(1);

        if (values.length > 1) {
            const max = Math.max(...values, 1);
            const step = width / (SPARKLINE_CAPACITY - 1);
            const offset = SPARKLINE_CAPACITY - values.length;
            values.forEach((value, i) => {
                const x = (offset + i) * step;
                const y = height - (value / max) * height;
                if (i === 0) {
                    cr.moveTo(x, y);
                } else {
                    cr.lineTo(x, y);
                }
            });
            cr.stroke();
        }

        cr.$dispose();
    });

    actor.add_child(labelWidget);
    actor.add_child(valueLabel);
    actor.add_child(sparkline);

    return { actor, valueLabel, sparkline, history };
}

export function updateSparkline(row, newValue) {
    row.history.push(newValue);
    row.valueLabel.set_text(String(Math.round(newValue)));
    row.sparkline.queue_repaint();
}

export function buildOverlayWidget() {
    const actor = new St.BoxLayout({ vertical: true, style_class: 'monitor-overlay-box' });
    const cpu = buildMetricRow('CPU');
    const ram = buildMetricRow('RAM');
    const disk = buildMetricRow('DISK');
    const net = buildMetricRow('NET');

    actor.add_child(cpu.actor);
    actor.add_child(ram.actor);
    actor.add_child(disk.actor);
    actor.add_child(net.actor);

    return { actor, rows: { cpu, ram, disk, net } };
}

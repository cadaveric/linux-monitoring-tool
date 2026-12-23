import St from 'gi://St';
import Clutter from 'gi://Clutter';
import Cairo from 'cairo';
import { RingBuffer } from './ringBuffer.js';

const SPARKLINE_CAPACITY = 60;
const SPARKLINE_WIDTH = 64;
const SPARKLINE_HEIGHT = 20;

export function buildMetricRow(label, { maxValue } = {}) {
    const actor = new St.BoxLayout({
        orientation: Clutter.Orientation.HORIZONTAL,
        style_class: 'monitor-overlay-card',
        y_align: Clutter.ActorAlign.CENTER,
    });

    const labelWidget = new St.Label({
        text: label,
        style_class: 'monitor-overlay-label',
        y_align: Clutter.ActorAlign.CENTER,
    });
    const valueLabel = new St.Label({
        text: '--',
        style_class: 'monitor-overlay-value',
        y_align: Clutter.ActorAlign.CENTER,
        x_align: Clutter.ActorAlign.END,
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
            const max = maxValue ?? Math.max(...values, 1);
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
    if (!Number.isFinite(newValue)) {
        return;
    }
    row.history.push(newValue);
    row.valueLabel.set_text(String(Math.round(newValue)));
    row.sparkline.queue_repaint();
}

export function buildOverlayWidget() {
    const actor = new St.BoxLayout({
        orientation: Clutter.Orientation.HORIZONTAL,
        style_class: 'monitor-overlay-box',
    });

    const cardsRow = new St.BoxLayout({
        orientation: Clutter.Orientation.HORIZONTAL,
        style_class: 'monitor-overlay-cards',
        x_expand: true,
        x_align: Clutter.ActorAlign.CENTER,
        y_align: Clutter.ActorAlign.CENTER,
    });

    const cpu = buildMetricRow('CPU', { maxValue: 100 });
    const ram = buildMetricRow('RAM', { maxValue: 100 });
    const disk = buildMetricRow('DISK', { maxValue: 100 });
    const net = buildMetricRow('NET');

    cardsRow.add_child(cpu.actor);
    cardsRow.add_child(ram.actor);
    cardsRow.add_child(disk.actor);
    cardsRow.add_child(net.actor);

    actor.add_child(cardsRow);

    return { actor, rows: { cpu, ram, disk, net } };
}

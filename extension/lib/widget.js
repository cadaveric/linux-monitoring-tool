import St from 'gi://St';
import Clutter from 'gi://Clutter';
import Pango from 'gi://Pango';
import Cairo from 'cairo';
import { RingBuffer } from './ringBuffer.js';

const HISTORY_LENGTH = 60;
const GRAPH_LINE_WIDTH = 1.5;

export function buildGraph({ history, color, maxValue, width, height }) {
    const graph = new St.DrawingArea({ width, height, y_align: Clutter.ActorAlign.CENTER });
    graph.connect('repaint', (area) => {
        const cr = area.get_context();
        const [areaWidth, areaHeight] = area.get_surface_size();
        const values = history.toArray();

        cr.setSourceRGBA(1, 1, 1, 0.06);
        cr.rectangle(0, 0, areaWidth, areaHeight);
        cr.fill();

        cr.setSourceRGBA(...color, 1);
        cr.setLineWidth(GRAPH_LINE_WIDTH);

        if (values.length > 1) {
            const max = maxValue ?? Math.max(...values, 1);
            const step = areaWidth / (HISTORY_LENGTH - 1);
            const offset = HISTORY_LENGTH - values.length;
            values.forEach((value, i) => {
                const x = (offset + i) * step;
                const y = areaHeight - GRAPH_LINE_WIDTH / 2 - (value / max) * (areaHeight - GRAPH_LINE_WIDTH);
                if (i === 0) {
                    cr.moveTo(x, y);
                } else {
                    cr.lineTo(x, y);
                }
            });
            cr.strokePreserve();
            cr.lineTo(areaWidth, areaHeight);
            cr.lineTo(offset * step, areaHeight);
            cr.closePath();
            cr.setSourceRGBA(...color, 0.22);
            cr.fill();
        }

        cr.$dispose();
    });
    return graph;
}

export function buildMetricRow(label, { color, maxValue, valueClass = '' }) {
    const content = new St.BoxLayout({
        orientation: Clutter.Orientation.HORIZONTAL,
        style_class: 'monitor-overlay-metric-content',
        y_align: Clutter.ActorAlign.CENTER,
    });
    const actor = new St.Button({
        style_class: 'monitor-overlay-metric',
        accessible_name: `${label} details`,
        can_focus: true,
        track_hover: true,
        y_expand: true,
        child: content,
    });

    const labelWidget = new St.Label({
        text: label,
        style_class: 'monitor-overlay-label',
        y_align: Clutter.ActorAlign.CENTER,
    });
    const valueLabel = new St.Label({
        text: '--',
        style_class: `monitor-overlay-value ${valueClass}`,
        y_align: Clutter.ActorAlign.CENTER,
    });
    for (const text of [labelWidget.clutter_text, valueLabel.clutter_text]) {
        text.ellipsize = Pango.EllipsizeMode.NONE;
    }

    const history = new RingBuffer(HISTORY_LENGTH);
    const graph = { history, color, maxValue };
    const sparkline = buildGraph({ ...graph, width: 96, height: 18 });

    content.add_child(labelWidget);
    content.add_child(valueLabel);
    content.add_child(sparkline);

    return { actor, valueLabel, sparkline, history, graph };
}

export function updateSparkline(row, newValue, text = `${Math.round(newValue)}%`) {
    if (!Number.isFinite(newValue)) {
        return;
    }
    row.history.push(newValue);
    row.valueLabel.set_text(text);
    row.sparkline.queue_repaint();
}

export function buildOverlayWidget() {
    const actor = new St.BoxLayout({
        orientation: Clutter.Orientation.HORIZONTAL,
        style_class: 'monitor-overlay-box',
    });

    const metricsRow = new St.BoxLayout({
        orientation: Clutter.Orientation.HORIZONTAL,
        style_class: 'monitor-overlay-metrics',
        x_expand: true,
        x_align: Clutter.ActorAlign.CENTER,
        y_expand: true,
    });

    const cpu = buildMetricRow('CPU', { color: [0.38, 0.72, 1.0], maxValue: 100 });
    const ram = buildMetricRow('RAM', { color: [0.76, 0.58, 1.0], maxValue: 100 });
    const disk = buildMetricRow('DISK', { color: [1.0, 0.72, 0.35], maxValue: 100 });
    const net = buildMetricRow('NET', { color: [0.38, 0.85, 0.58], valueClass: 'monitor-overlay-value-rate' });

    metricsRow.add_child(cpu.actor);
    metricsRow.add_child(ram.actor);
    metricsRow.add_child(disk.actor);
    metricsRow.add_child(net.actor);

    actor.add_child(metricsRow);

    return { actor, rows: { cpu, ram, disk, net } };
}

import St from 'gi://St';
import Clutter from 'gi://Clutter';
import Pango from 'gi://Pango';
import Cairo from 'cairo';
import { METRICS } from './metrics.js';
import { RingBuffer } from './ringBuffer.js';

const HISTORY_LENGTH = 60;
const GRAPH_LINE_WIDTH = 1.5;

// `source` is read on every repaint, so its color can change later.
export function buildGraph(source) {
    const graph = new St.DrawingArea({ y_align: Clutter.ActorAlign.CENTER });
    graph.connect('repaint', (area) => {
        const { history, maxValue } = source;
        const color = source.color.map((part) => part / 255);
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

export function buildMetricRow(label, { maxValue, valueClass = '' } = {}) {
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
    const graph = { history, maxValue, color: [128, 128, 128] };
    const sparkline = buildGraph(graph);

    content.add_child(labelWidget);
    content.add_child(valueLabel);
    content.add_child(sparkline);

    return { actor, labelWidget, valueLabel, sparkline, history, graph };
}

export function updateSparkline(row, newValue, text = `${Math.round(newValue)}%`) {
    if (!Number.isFinite(newValue)) {
        return;
    }
    row.history.push(newValue);
    row.valueLabel.set_text(text);
    row.sparkline.queue_repaint();
}

export function setAlert(row, isAlert) {
    if (isAlert) {
        row.valueLabel.add_style_class_name('monitor-overlay-value-alert');
    } else {
        row.valueLabel.remove_style_class_name('monitor-overlay-value-alert');
    }
}

export function buildOverlayWidget({ maxFanRpm }) {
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

    const options = {
        net: { valueClass: 'monitor-overlay-value-rate' },
        disk: { valueClass: 'monitor-overlay-value-rate' },
        fan: { maxValue: maxFanRpm, valueClass: 'monitor-overlay-value-fan' },
        battery: {},
    };
    const rows = Object.fromEntries(Object.entries(METRICS).map(([key, { label }]) =>
        [key, buildMetricRow(label, options[key] ?? { maxValue: 100 })]));
    Object.values(rows).forEach((row) => metricsRow.add_child(row.actor));

    actor.add_child(metricsRow);

    return { actor, metricsRow, rows };
}

const ALIGNMENTS = { left: Clutter.ActorAlign.START, center: Clutter.ActorAlign.CENTER, right: Clutter.ActorAlign.END };

export function applyAppearance({ actor, metricsRow, rows }, look, availableWidth) {
    const alpha = (1 - look.transparency / 100).toFixed(2);
    actor.style = `background-color: rgba(${look.background.join(', ')}, ${alpha}); height: ${look.height}px; font-size: ${look.fontSize}px;`;
    metricsRow.style = `spacing: ${look.spacing}px;`;
    metricsRow.x_align = ALIGNMENTS[look.alignment];

    look.order.forEach((key, i) => {
        const { actor: button, labelWidget, sparkline, graph } = rows[key];
        metricsRow.set_child_at_index(button, i);
        button.visible = look.visible.includes(key);
        labelWidget.visible = look.showLabels;
        graph.color = look.colors[key];
        sparkline.style = `width: ${look.graphWidth}px; height: ${look.height - 14}px;`;
        sparkline.visible = look.showGraphs;
        sparkline.queue_repaint();
    });
    if (look.showGraphs && metricsRow.get_preferred_width(-1)[1] > availableWidth) {
        look.order.forEach((key) => rows[key].sparkline.hide());
    }
}

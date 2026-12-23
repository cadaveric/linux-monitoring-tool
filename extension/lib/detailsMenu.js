import Clutter from 'gi://Clutter';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

import { buildGraph } from './widget.js';

const LIST_LENGTH = 5;

function buildLine(name = '') {
    const actor = new St.BoxLayout({ style_class: 'monitor-overlay-line' });
    const nameLabel = new St.Label({ text: name, style_class: 'monitor-overlay-line-name', x_expand: true });
    const valueLabel = new St.Label({ text: '–', style_class: 'monitor-overlay-line-value' });
    actor.add_child(nameLabel);
    actor.add_child(valueLabel);
    return { actor, nameLabel, valueLabel };
}

export class DetailsMenu {
    constructor({ row, title, stats, listTitle = null, showCores = false, onOpen, openPreferences }) {
        this.menu = new PopupMenu.PopupMenu(row.actor, 0.5, St.Side.TOP);
        this.menu.box.add_style_class_name('monitor-overlay-menu');
        this.menu.actor.hide();
        Main.uiGroup.add_child(this.menu.actor);

        const item = new PopupMenu.PopupBaseMenuItem({ reactive: false, can_focus: false });
        const content = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            style_class: 'monitor-overlay-details',
            x_expand: true,
        });
        item.add_child(content);
        this.menu.addMenuItem(item);

        content.add_child(new St.Label({ text: title, style_class: 'monitor-overlay-title' }));
        this._subtitle = new St.Label({ style_class: 'monitor-overlay-line-name', visible: false });
        content.add_child(this._subtitle);

        this._graph = buildGraph({ ...row.graph, width: -1, height: 64 });
        this._graph.x_expand = true;
        content.add_child(this._graph);

        if (showCores) {
            this._cores = [];
            this._coresArea = new St.DrawingArea({ height: 32, x_expand: true });
            this._coresArea.connect('repaint', (area) => this._drawCores(area, row.graph.color));
            content.add_child(new St.Label({ text: 'Cores', style_class: 'monitor-overlay-heading' }));
            content.add_child(this._coresArea);
        }

        this._stats = {};
        for (const [key, name] of stats) {
            this._stats[key] = buildLine(name);
            content.add_child(this._stats[key].actor);
        }

        if (listTitle) {
            content.add_child(new St.Label({ text: listTitle, style_class: 'monitor-overlay-heading' }));
            this._list = Array.from({ length: LIST_LENGTH }, () => buildLine());
            this._list.forEach((line) => content.add_child(line.actor));
            this.setList([{ name: 'Measuring…', value: '' }]);
        }

        this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        this.menu.addAction('Bar settings…', openPreferences);

        this.menu.connect('open-state-changed', (_menu, isOpen) => {
            if (isOpen) {
                onOpen();
            }
        });
        row.actor.connect('clicked', () => this.menu.toggle());
    }

    get isOpen() {
        return this.menu.isOpen;
    }

    setSubtitle(text) {
        this._subtitle.visible = Boolean(text);
        this._subtitle.text = text ?? '';
    }

    setStats(values) {
        for (const [key, text] of Object.entries(values)) {
            this._stats[key].actor.visible = text !== null;
            this._stats[key].valueLabel.text = text ?? '';
        }
    }

    setList(items) {
        this._list.forEach((line, i) => {
            line.actor.visible = i < items.length;
            line.nameLabel.text = items[i]?.name ?? '';
            line.valueLabel.text = items[i]?.value ?? '';
        });
    }

    setCores(percentages) {
        this._cores = percentages;
        this._coresArea.queue_repaint();
    }

    redraw() {
        this._graph.queue_repaint();
        this.menu.box.queue_redraw();
    }

    destroy() {
        this.menu.destroy();
    }

    _drawCores(area, color) {
        const cr = area.get_context();
        const [width, height] = area.get_surface_size();
        const gap = 3;
        const barWidth = (width + gap) / this._cores.length - gap;
        this._cores.forEach((percent, i) => {
            const x = i * (barWidth + gap);
            const barHeight = Math.max(1.5, height * percent / 100);
            cr.setSourceRGBA(1, 1, 1, 0.06);
            cr.rectangle(x, 0, barWidth, height);
            cr.fill();
            cr.setSourceRGBA(...color, 1);
            cr.rectangle(x, height - barHeight, barWidth, barHeight);
            cr.fill();
        });
        cr.$dispose();
    }
}

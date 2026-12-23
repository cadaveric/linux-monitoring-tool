import Adw from 'gi://Adw';
import Gdk from 'gi://Gdk';
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk';
import { ExtensionPreferences } from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import { METRICS, completeOrder, moveMetric } from './lib/metrics.js';

function addSlider(group, settings, key, { title, subtitle = '', lower = 0, upper, unit }) {
    const scale = new Gtk.Scale({
        adjustment: new Gtk.Adjustment({ lower, upper, step_increment: 1, page_increment: 5 }),
        digits: 0,
        draw_value: true,
        value_pos: Gtk.PositionType.LEFT,
        width_request: 240,
        valign: Gtk.Align.CENTER,
    });
    scale.set_format_value_func((_scale, value) => `${Math.round(value)}${unit}`);
    settings.bind(key, scale.adjustment, 'value', Gio.SettingsBindFlags.DEFAULT);
    const row = new Adw.ActionRow({ title, subtitle });
    row.add_suffix(scale);
    group.add(row);
}

function addSwitch(group, settings, key, title, subtitle = '') {
    const row = new Adw.SwitchRow({ title, subtitle });
    settings.bind(key, row, 'active', Gio.SettingsBindFlags.DEFAULT);
    group.add(row);
}

function addNumber(group, settings, key, { title, subtitle = '', lower, upper }) {
    const row = new Adw.SpinRow({ title, subtitle, adjustment: new Gtk.Adjustment({ lower, upper, step_increment: 1 }) });
    settings.bind(key, row, 'value', Gio.SettingsBindFlags.DEFAULT);
    group.add(row);
}

function addChoice(group, settings, key, title, choices) {
    const values = Object.keys(choices);
    const row = new Adw.ComboRow({ title, model: Gtk.StringList.new(Object.values(choices)) });
    const sync = () => {
        row.selected = values.indexOf(settings.get_string(key));
    };
    sync();
    row.connect('notify::selected', () => settings.set_string(key, values[row.selected]));
    settings.connect(`changed::${key}`, sync);
    group.add(row);
}

function buildColorButton(settings, key, tooltip) {
    const button = new Gtk.ColorDialogButton({
        dialog: new Gtk.ColorDialog({ with_alpha: false }),
        valign: Gtk.Align.CENTER,
        tooltip_text: tooltip,
    });
    const sync = () => {
        const color = new Gdk.RGBA();
        color.parse(settings.get_string(key));
        if (!button.rgba?.equal(color)) {
            button.rgba = color;
        }
    };
    sync();
    button.connect('notify::rgba', () => {
        const { red, green, blue } = button.rgba;
        const hex = [red, green, blue].map((part) => Math.round(part * 255).toString(16).padStart(2, '0')).join('');
        settings.set_string(key, `#${hex}`);
    });
    settings.connect(`changed::${key}`, sync);
    return button;
}

function buildMetricRow(settings, key) {
    const { name } = METRICS[key];
    const row = new Adw.ActionRow({ title: name });
    const buttons = [['go-up-symbolic', 'up', -1], ['go-down-symbolic', 'down', 1]].map(([icon, direction, offset]) => {
        const button = new Gtk.Button({
            icon_name: icon,
            tooltip_text: `Move ${name} ${direction}`,
            valign: Gtk.Align.CENTER,
            css_classes: ['flat'],
        });
        button.connect('clicked', () => {
            settings.set_strv('metric-order', moveMetric(completeOrder(settings.get_strv('metric-order')), key, offset));
        });
        row.add_suffix(button);
        return button;
    });
    row.add_suffix(buildColorButton(settings, `color-${key}`, `${name} graph color`));
    const toggle = new Gtk.Switch({ valign: Gtk.Align.CENTER, tooltip_text: `Show ${name}` });
    settings.bind(`show-${key}`, toggle, 'active', Gio.SettingsBindFlags.DEFAULT);
    row.add_suffix(toggle);
    row.activatable_widget = toggle;
    return { row, buttons };
}

function buildMetricsGroup(settings) {
    const group = new Adw.PreferencesGroup({ title: 'Metrics', description: 'Choose what to show, in which order and color' });
    const rows = Object.fromEntries(Object.keys(METRICS).map((key) => [key, buildMetricRow(settings, key)]));
    const arrange = () => {
        const order = completeOrder(settings.get_strv('metric-order'));
        Object.values(rows).forEach(({ row }) => row.get_parent() && group.remove(row));
        order.forEach((key, i) => {
            const { row, buttons: [up, down] } = rows[key];
            up.sensitive = i > 0;
            down.sensitive = i < order.length - 1;
            group.add(row);
        });
    };
    arrange();
    settings.connect('changed::metric-order', arrange);
    return group;
}

export default class MonitorOverlayPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();
        // The settings object must live as long as the window that listens to it.
        window._settings = settings;
        window.set_default_size(660, 760);

        const appearance = new Adw.PreferencesPage({ title: 'Appearance', icon_name: 'applications-graphics-symbolic' });
        const bar = new Adw.PreferencesGroup({ title: 'Bar' });
        addChoice(bar, settings, 'position', 'Position', { top: 'Top', bottom: 'Bottom' });
        addSlider(bar, settings, 'transparency', { title: 'Transparency', subtitle: 'Text and graphs stay solid', upper: 100, unit: '%' });
        const backgroundRow = new Adw.ActionRow({ title: 'Background color' });
        backgroundRow.add_suffix(buildColorButton(settings, 'background-color', 'Background color'));
        bar.add(backgroundRow);
        addSlider(bar, settings, 'bar-height', { title: 'Height', lower: 24, upper: 56, unit: ' px' });
        appearance.add(bar);

        const content = new Adw.PreferencesGroup({ title: 'Content' });
        addChoice(content, settings, 'alignment', 'Alignment', { left: 'Left', center: 'Center', right: 'Right' });
        addSlider(content, settings, 'font-size', { title: 'Text size', lower: 9, upper: 20, unit: ' px' });
        addSlider(content, settings, 'spacing', { title: 'Space between metrics', upper: 60, unit: ' px' });
        addSwitch(content, settings, 'show-labels', 'Show names', 'CPU, GPU, RAM…');
        addSwitch(content, settings, 'show-graphs', 'Show graphs', 'Hidden automatically if the bar is too narrow');
        addSlider(content, settings, 'graph-width', { title: 'Graph width', lower: 24, upper: 200, unit: ' px' });
        appearance.add(content);
        window.add(appearance);

        const metrics = new Adw.PreferencesPage({ title: 'Metrics', icon_name: 'view-list-symbolic' });
        metrics.add(buildMetricsGroup(settings));
        window.add(metrics);

        const behavior = new Adw.PreferencesPage({ title: 'Behavior', icon_name: 'preferences-system-symbolic' });
        const general = new Adw.PreferencesGroup({ title: 'General' });
        addNumber(general, settings, 'update-interval', { title: 'Update every', subtitle: 'Seconds. Longer uses less battery.', lower: 1, upper: 10 });
        addChoice(general, settings, 'temperature-unit', 'Temperature', { celsius: 'Celsius (°C)', fahrenheit: 'Fahrenheit (°F)' });
        addChoice(general, settings, 'network-unit', 'Network speed', { bytes: 'Bytes (MB/s)', bits: 'Bits (Mbps)' });
        addSwitch(general, settings, 'show-public-ip', 'Show public IP', 'Asks api.ipify.org each time you open the network panel');
        behavior.add(general);

        const warnings = new Adw.PreferencesGroup({ title: 'Warnings', description: 'A value turns red when it reaches its limit' });
        addNumber(warnings, settings, 'alert-cpu', { title: 'Processor temperature', subtitle: '°C', lower: 50, upper: 120 });
        addNumber(warnings, settings, 'alert-ram', { title: 'Memory in use', subtitle: '%', lower: 10, upper: 100 });
        addNumber(warnings, settings, 'alert-disk', { title: 'Disk space used', subtitle: '%', lower: 10, upper: 100 });
        addNumber(warnings, settings, 'alert-battery', { title: 'Battery left', subtitle: '%, while unplugged', lower: 0, upper: 100 });
        behavior.add(warnings);

        const reset = new Adw.PreferencesGroup();
        const resetButton = new Gtk.Button({ label: 'Reset all settings', halign: Gtk.Align.CENTER, css_classes: ['destructive-action', 'pill'] });
        resetButton.connect('clicked', () => settings.settings_schema.list_keys().forEach((key) => settings.reset(key)));
        reset.add(resetButton);
        behavior.add(reset);
        window.add(behavior);
    }
}

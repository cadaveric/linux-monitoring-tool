import Adw from 'gi://Adw';
import Gtk from 'gi://Gtk';
import Gio from 'gi://Gio';
import { ExtensionPreferences } from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

export default class MonitorOverlayPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();
        const page = new Adw.PreferencesPage();
        const group = new Adw.PreferencesGroup({ title: 'System Monitor Overlay' });
        page.add(group);

        const transparencyRow = new Adw.ActionRow({ title: 'Background transparency', subtitle: 'Text and graphs stay solid' });
        const scale = new Gtk.Scale({
            adjustment: new Gtk.Adjustment({ lower: 0, upper: 100, step_increment: 5, page_increment: 10 }),
            digits: 0,
            draw_value: true,
            value_pos: Gtk.PositionType.LEFT,
            hexpand: true,
            width_request: 240,
            valign: Gtk.Align.CENTER,
        });
        scale.set_format_value_func((_scale, value) => `${Math.round(value)}%`);
        settings.bind('transparency', scale.adjustment, 'value', Gio.SettingsBindFlags.DEFAULT);
        transparencyRow.add_suffix(scale);
        group.add(transparencyRow);

        const metricRows = [
            ['show-cpu', 'Show CPU'],
            ['show-gpu', 'Show GPU'],
            ['show-ram', 'Show RAM'],
            ['show-disk', 'Show disk'],
            ['show-net', 'Show network'],
            ['show-fan', 'Show fan speed'],
            ['show-battery', 'Show battery'],
        ];
        for (const [key, title] of metricRows) {
            const row = new Adw.SwitchRow({ title });
            settings.bind(key, row, 'active', Gio.SettingsBindFlags.DEFAULT);
            group.add(row);
        }

        window.add(page);
    }
}

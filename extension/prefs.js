import Adw from 'gi://Adw';
import Gtk from 'gi://Gtk';
import Gio from 'gi://Gio';
import { ExtensionPreferences } from 'resource:///org/gnome/shell/extensions/prefs.js';

export default class MonitorOverlayPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();
        const page = new Adw.PreferencesPage();
        const group = new Adw.PreferencesGroup({ title: 'System Monitor Overlay' });
        page.add(group);

        const opacityRow = new Adw.SpinRow({
            title: 'Opacity',
            adjustment: new Gtk.Adjustment({ lower: 0.3, upper: 1.0, step_increment: 0.02 }),
            digits: 2,
        });
        settings.bind('opacity', opacityRow, 'value', Gio.SettingsBindFlags.DEFAULT);
        group.add(opacityRow);

        const metricRows = [
            ['show-cpu', 'Show CPU'],
            ['show-ram', 'Show RAM'],
            ['show-disk', 'Show disk'],
            ['show-net', 'Show network'],
        ];
        for (const [key, title] of metricRows) {
            const row = new Adw.SwitchRow({ title });
            settings.bind(key, row, 'active', Gio.SettingsBindFlags.DEFAULT);
            group.add(row);
        }

        window.add(page);
    }
}

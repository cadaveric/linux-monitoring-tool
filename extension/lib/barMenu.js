import Clutter from 'gi://Clutter';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import { Slider } from 'resource:///org/gnome/shell/ui/slider.js';

import { METRICS } from './metrics.js';

export class BarMenu {
    constructor(barActor, settings, metricKeys, openPreferences) {
        this._barActor = barActor;
        this._settings = settings;

        this._menu = new PopupMenu.PopupMenu(Main.layoutManager.dummyCursor, 0, St.Side.TOP);
        this._menu.box.add_style_class_name('monitor-overlay-menu');
        this._menu.actor.hide();
        Main.uiGroup.add_child(this._menu.actor);
        this._manager = new PopupMenu.PopupMenuManager(barActor);
        this._manager.addMenu(this._menu);

        const transparencyItem = new PopupMenu.PopupBaseMenuItem({ activate: false, hover: false, can_focus: false });
        transparencyItem.add_child(new St.Label({ text: 'Transparency', y_align: Clutter.ActorAlign.CENTER }));
        this._slider = new Slider(0);
        this._slider.add_style_class_name('monitor-overlay-slider');
        this._slider.accessible_name = 'Transparency';
        this._slider.connect('notify::value', () => settings.set_int('transparency', Math.round(this._slider.value * 100)));
        transparencyItem.add_child(this._slider);
        this._menu.addMenuItem(transparencyItem);
        this._menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

        this._switches = new Map();
        for (const key of metricKeys) {
            const item = new PopupMenu.PopupSwitchMenuItem(METRICS[key].name, true);
            // Keeps the menu open, so that several metrics can be switched in one go.
            item.activate = () => item.toggle();
            item.connect('toggled', (_item, isOn) => settings.set_boolean(`show-${key}`, isOn));
            this._menu.addMenuItem(item);
            this._switches.set(key, item);
        }

        this._menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        this._menu.addAction('Bar settings…', openPreferences);

        const rightClick = new Clutter.ClickGesture({ required_button: Clutter.BUTTON_SECONDARY, recognize_on_press: true });
        rightClick.connect('recognize', () => this._open(rightClick.get_coords_abs().x));
        barActor.add_action(rightClick);
    }

    close() {
        this._menu.close({ animate: false });
    }

    destroy() {
        this._menu.destroy();
    }

    _open(x) {
        this._slider.value = this._settings.get_int('transparency') / 100;
        this._switches.forEach((item, key) => item.setToggleState(this._settings.get_boolean(`show-${key}`)));
        const [, barY] = this._barActor.get_transformed_position();
        Main.layoutManager.setDummyCursorGeometry(x, barY + this._barActor.height, 0, 0);
        this._menu.open();
    }
}

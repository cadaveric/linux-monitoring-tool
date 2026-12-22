import { Extension } from 'resource:///org/gnome/shell/extensions/extension.js';

export default class MonitorOverlayExtension extends Extension {
    enable() {
        console.log('MonitorOverlay: enabled');
    }

    disable() {
        console.log('MonitorOverlay: disabled');
    }
}

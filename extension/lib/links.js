import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import { parseWiredSpeed } from './linkStats.js';

const NM = 'org.freedesktop.NetworkManager';
const PROPERTIES = 'org.freedesktop.DBus.Properties';

function callNetworkManager(path, iface, method, args, cancellable) {
    return new Promise((resolve, reject) => {
        Gio.DBus.system.call(NM, path, iface, method, args, null, Gio.DBusCallFlags.NO_AUTO_START, 2000, cancellable,
            (bus, result) => {
                try {
                    resolve(bus.call_finish(result).recursiveUnpack()[0]);
                } catch (e) {
                    reject(e);
                }
            });
    });
}

// Speed is the current sending rate in kbit/s. These are values NetworkManager already has, so nothing is scanned.
async function readWifi(name, cancellable) {
    const device = await callNetworkManager('/org/freedesktop/NetworkManager', NM, 'GetDeviceByIpIface',
        new GLib.Variant('(s)', [name]), cancellable);
    const { Bitrate: speed, ActiveAccessPoint: accessPoint } = await callNetworkManager(device, PROPERTIES, 'GetAll',
        new GLib.Variant('(s)', [`${NM}.Device.Wireless`]), cancellable);
    if (accessPoint === '/') {
        return {};
    }
    const signal = await callNetworkManager(accessPoint, PROPERTIES, 'Get',
        new GLib.Variant('(ss)', [`${NM}.AccessPoint`, 'Strength']), cancellable);
    return { speed, signal };
}

// Asynchronous because the kernel may have to ask a slow network adapter.
function readWired(name, cancellable) {
    return new Promise((resolve, reject) => {
        Gio.File.new_for_path(`/sys/class/net/${name}/speed`).load_contents_async(cancellable, (file, result) => {
            try {
                const [, contents] = file.load_contents_finish(result);
                resolve({ speed: parseWiredSpeed(new TextDecoder().decode(contents)) });
            } catch (e) {
                reject(e);
            }
        });
    });
}

export function readLinks(names, cancellable) {
    return Promise.all(names.map(async (name) => {
        const isWifi = name.startsWith('wl');
        try {
            return { isWifi, ...await (isWifi ? readWifi : readWired)(name, cancellable) };
        } catch {
            // Unplugged adapters, virtual ones and a missing NetworkManager all end up here.
            return { isWifi };
        }
    }));
}

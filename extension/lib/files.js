import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

export function readFile(path) {
    const [, contents] = GLib.file_get_contents(path);
    return new TextDecoder().decode(contents);
}

export function listDirectory(path) {
    const names = [];
    const dir = GLib.Dir.open(path, 0);
    let name;
    while ((name = dir.read_name()) !== null) {
        names.push(name);
    }
    dir.close();
    return names;
}

export function hasDevice(deviceClass, name) {
    return GLib.file_test(`/sys/class/${deviceClass}/${name}/device`, GLib.FileTest.EXISTS);
}

export function readFilesystem(path) {
    const info = Gio.File.new_for_path(path).query_filesystem_info('filesystem::used,filesystem::free', null);
    return {
        used: info.get_attribute_uint64('filesystem::used'),
        free: info.get_attribute_uint64('filesystem::free'),
    };
}

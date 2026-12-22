export const VIRTUAL_PREFIXES = ['lo', 'docker', 'veth', 'br-', 'virbr', 'tun', 'tap', 'wg'];
export const PHYSICAL_PREFIXES = ['en', 'wl', 'eth', 'wlan'];

export function isPhysicalInterface(name, hasDevice) {
    if (VIRTUAL_PREFIXES.some((prefix) => name.startsWith(prefix))) {
        return false;
    }
    if (hasDevice) {
        return true;
    }
    return PHYSICAL_PREFIXES.some((prefix) => name.startsWith(prefix));
}

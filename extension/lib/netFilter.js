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

const INTERFACE_KINDS = [
    [/^wl/, 'Wi-Fi'],
    [/^(en|eth)/, 'Ethernet'],
    [/^ww/, 'Mobile'],
    [/^(docker|br-)/, 'Docker'],
    [/^(podman|cni)/, 'Podman'],
    [/^(virbr|vnet)/, 'Virtual machines'],
    [/^(lxc|lxd|incus)/, 'Linux containers'],
    [/^tailscale/, 'Tailscale'],
    [/^(tun|tap|wg|ppp|proton|nordlynx)/, 'VPN'],
];

function describeInterface(name) {
    const kind = INTERFACE_KINDS.find(([pattern]) => pattern.test(name))?.[1];
    return kind ? `${kind} (${name})` : name;
}

function limit(lines, length) {
    if (lines.length <= length) {
        return lines;
    }
    return [...lines.slice(0, length - 1), { name: `${lines.length - length + 1} more`, value: '' }];
}

// Takes the output of `ip -j addr`.
export function groupAddresses(interfaces, isPhysical, length) {
    const linesOf = (group) => limit(group.flatMap(({ ifname, addr_info: addresses = [] }) =>
        addresses.map(({ local }) => ({ name: describeInterface(ifname), value: local }))), length);
    const others = interfaces.filter(({ ifname }) => ifname && ifname !== 'lo');
    return {
        local: linesOf(others.filter(({ ifname }) => isPhysical(ifname))),
        virtual: linesOf(others.filter(({ ifname }) => !isPhysical(ifname))),
    };
}

export function parseBattery(ueventText) {
    const field = (name) => ueventText.match(new RegExp(`^POWER_SUPPLY_${name}=(.*)$`, 'm'))?.[1];
    const micro = (name) => (field(name) === undefined ? null : Number(field(name)) / 1e6);

    // Batteries report either energy (Wh, W) or charge (Ah, A).
    const volts = micro('VOLTAGE_NOW') ?? 0;
    const wattHours = (suffix) => micro(`ENERGY_${suffix}`) ?? (micro(`CHARGE_${suffix}`) ?? 0) * volts;
    const energy = wattHours('NOW');
    const full = wattHours('FULL');
    const design = wattHours('FULL_DESIGN');
    const watts = Math.abs(micro('POWER_NOW') ?? (micro('CURRENT_NOW') ?? 0) * volts);
    const status = field('STATUS') ?? 'Unknown';

    let secondsLeft = null;
    if (watts > 0 && status === 'Discharging') {
        secondsLeft = energy / watts * 3600;
    } else if (watts > 0 && status === 'Charging') {
        secondsLeft = Math.max(0, full - energy) / watts * 3600;
    }
    return {
        percent: Number(field('CAPACITY')),
        status,
        watts,
        energy,
        full,
        secondsLeft,
        healthPercent: design > 0 ? Math.min(100, 100 * full / design) : null,
        cycles: Number(field('CYCLE_COUNT') ?? 0) || null,
    };
}

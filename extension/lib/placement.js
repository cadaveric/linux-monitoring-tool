// Follows LayoutManager._updateRegions(), so that a panel or dock counts here
// exactly when the Shell reserves space for it.
function reservedSide(rect, monitor) {
    const left = rect.x <= monitor.x;
    const right = rect.x + rect.width >= monitor.x + monitor.width;
    const top = rect.y <= monitor.y;
    const bottom = rect.y + rect.height >= monitor.y + monitor.height;
    if (left && right) {
        return top ? 'top' : bottom && 'bottom';
    }
    if (top && bottom) {
        return left ? 'left' : right && 'right';
    }
    return (left && 'left') || (top && 'top') || (right && 'right') || (bottom && 'bottom');
}

function overlaps(rect, monitor) {
    return rect.width > 0 && rect.height > 0 &&
        rect.x < monitor.x + monitor.width && rect.x + rect.width > monitor.x &&
        rect.y < monitor.y + monitor.height && rect.y + rect.height > monitor.y;
}

export function placeBar({ monitor, position, barHeight, reserved }) {
    const depths = reserved
        .filter((rect) => overlaps(rect, monitor) && reservedSide(rect, monitor) === position)
        .map((rect) => (position === 'top' ? rect.y + rect.height - monitor.y : monitor.y + monitor.height - rect.y));
    const offset = Math.round(Math.max(0, ...depths));
    const depth = offset + barHeight;
    const monitorBottom = monitor.y + monitor.height;
    return position === 'top'
        ? { barY: monitor.y + offset, strutY: monitor.y, strutHeight: depth }
        : { barY: monitorBottom - depth, strutY: monitorBottom - depth, strutHeight: depth };
}

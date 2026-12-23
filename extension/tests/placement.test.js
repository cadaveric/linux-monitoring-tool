import { placeBar } from '../lib/placement.js';
import { assertEqual } from './assert.js';

const monitor = { x: 0, y: 0, width: 1000, height: 800 };
const rect = (x, y, width, height) => ({ x, y, width, height });
const place = (position, reserved, on = monitor) => {
    const { barY, strutY, strutHeight } = placeBar({ monitor: on, position, barHeight: 32, reserved });
    return [barY, strutY, strutHeight].join();
};
const topPanel = rect(0, 0, 1000, 29);
const bottomPanel = rect(0, 762, 1000, 38);

assertEqual(place('top', []), '0,0,32', 'free top edge');
assertEqual(place('top', [topPanel]), '29,0,61', 'below a top panel, reserving both');
assertEqual(place('top', [bottomPanel]), '0,0,32', 'a bottom panel does not move a top bar');
assertEqual(place('bottom', []), '768,768,32', 'free bottom edge');
assertEqual(place('bottom', [topPanel, bottomPanel]), '730,730,70', 'above a bottom panel');
assertEqual(place('bottom', [rect(300, 740, 400, 60)]), '708,708,92', 'above a centered dock');
assertEqual(place('top', [rect(0, 0, 60, 800)]), '0,0,32', 'a full-height side dock does not move the bar');
assertEqual(place('bottom', [rect(0, 29, 60, 771)]), '768,768,32', 'a side dock below the panel does not move the bar');
assertEqual(place('top', [rect(0, -29, 1000, 29)]), '0,0,32', 'a panel hidden off-screen is ignored');
assertEqual(place('top', [rect(0, 0, 1000, 0)]), '0,0,32', 'an empty panel is ignored');

const second = { x: 1000, y: 100, width: 500, height: 600 };
assertEqual(place('top', [topPanel], second), '100,100,32', 'panels on another monitor are ignored');
assertEqual(place('top', [rect(1000, 100, 500, 29)], second), '129,100,61', 'offset monitor');

print('All placement tests passed');

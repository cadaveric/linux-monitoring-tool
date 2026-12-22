# System Monitor Overlay Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a GNOME Shell extension that overlays a small, always-visible, click-through widget on the desktop showing live CPU, RAM, disk, and network stats with sparklines.

**Architecture:** A GJS (ES-module format) GNOME Shell extension. Pure, dependency-free logic modules (parsing `/proc` text, classifying network interfaces, formatting rates, disk-usage math, a ring buffer for sparkline history) are unit-tested directly with `gjs`. Those modules are then wired into a Shell-integrated layer (`extension.js`, `widget.js`) that samples real `/proc` files on a timer, draws an `St.Widget` added to the Shell's chrome layer via `addChrome()`, and reacts to fullscreen/overview/lock-screen state. Shell-integration behavior has no automated test harness and is verified manually per task.

**Tech Stack:** GJS (GNOME Shell's JavaScript, ES modules), GNOME Shell Extension API (`St`, `Clutter`, `GLib`, `Gio`, `Main`), GSettings/GSchema for preferences, Cairo (via `St.DrawingArea`) for sparklines. No npm, no build step, no external runtime dependencies.

**Spec:** `docs/superpowers/specs/2026-12-22-system-monitor-overlay-design.md`

## Global Constraints

- Target GNOME Shell 51 on Wayland/Mutter; use the GNOME 45+ extension format (ES modules, `extension.js` exports a class extending `Extension`).
- No `wlr-layer-shell`/XWayland workaround — overlay is a Shell chrome actor added via `Main.layoutManager.addChrome()`.
- Extension UUID (fixed for the whole project): `monitor-overlay@ikatsarov.dev`.
- Click-through by default: `affectsInputRegion: false` on the chrome actor.
- Auto-hide while any window is fullscreen: `trackFullscreen: true` on the chrome actor, plus explicit handling in Task 7 for overview/lock-screen.
- Metrics sampled every 1s (CPU, RAM, network); disk usage sampled every 5s.
- No spawning of external processes (`top`, `vmstat`, etc.) for sampling — read `/proc/stat`, `/proc/meminfo`, `/proc/net/dev` and use `statvfs`-equivalent GLib/Gio calls directly.
- Network throughput counts only "physical" interfaces: denylist prefixes `lo`, `docker`, `veth`, `br-`, `virbr`, `tun`, `tap`, `wg`, plus requiring `/sys/class/net/<iface>/device` to exist OR the name to start with a recognized physical prefix (`en`, `wl`, `eth`, `wlan`).
- Overlay shown on the primary monitor only.
- Position (screen corner) and opacity are configurable via GSettings-backed preferences (`prefs.js`); not mouse-draggable.
- No build step: plain `.js` source files, installed via a copy/symlink script into `~/.local/share/gnome-shell/extensions/monitor-overlay@ikatsarov.dev/`.

## Review Focus

- Toggling the extension off and back on (`disable()` → `enable()`) must not leave stray `GLib` timers running or create a second overlay widget — covered in Task 6.
- CPU percentage must come from the delta between two `/proc/stat` samples, not a single snapshot (a single snapshot can't yield a percentage) — covered in Task 2.
- A host with a VPN tunnel (`wg0`/`tun0`) and Docker bridge/veth interfaces alongside real Wi-Fi/Ethernet must not double-count or drop real traffic in the combined throughput number — covered in Task 3.
- Disk usage must not crash the extension if a filesystem reports zero total blocks (e.g. certain pseudo-filesystems) — covered in Task 4.
- Rapidly toggling the Activities overview and the lock screen must not leave the overlay stuck hidden or flickering — covered in Task 7.

---

## Task 1: Project scaffolding & extension skeleton

**Files:**
- Create: `extension/metadata.json`
- Create: `extension/extension.js`
- Create: `.gitignore`
- Create: `CHANGELOG.md`

**Interfaces:**
- Produces: a loadable, inert GNOME Shell extension with UUID `monitor-overlay@ikatsarov.dev`, exporting a default class with `enable()`/`disable()` methods that later tasks extend.

- [ ] **Step 1: Initialize git**

Run: `git init && git add -A && git status`
Expected: repo initialized, `docs/superpowers/` and new scaffolding staged.

- [ ] **Step 2: Write `extension/metadata.json`**

```json
{
  "uuid": "monitor-overlay@ikatsarov.dev",
  "name": "System Monitor Overlay",
  "description": "Always-visible, click-through CPU/RAM/disk/network overlay",
  "shell-version": ["45", "46", "47", "48", "49", "50", "51"],
  "url": ""
}
```

- [ ] **Step 3: Write `extension/extension.js` skeleton**

Export a default class `MonitorOverlayExtension extends Extension` (from `resource:///org/gnome/shell/extensions/extension.js`) with `enable()` that logs `'MonitorOverlay: enabled'` via `console.log` and `disable()` that logs `'MonitorOverlay: disabled'`. No widget yet.

- [ ] **Step 4: Write `.gitignore`**

Ignore `*.swp`, `.DS_Store`.

- [ ] **Step 5: Install and enable the extension, verify it loads**

Run:
```bash
ln -sfn "$(pwd)/extension" ~/.local/share/gnome-shell/extensions/monitor-overlay@ikatsarov.dev
gnome-extensions enable monitor-overlay@ikatsarov.dev
journalctl --user -b --no-pager | grep MonitorOverlay | tail -5
```
Expected: `gnome-extensions enable` succeeds with no error, and the log shows `MonitorOverlay: enabled`. (On Wayland, if the extension was not already known to the running Shell session, log out/in once first — this is a one-time step for this session, not a per-task requirement going forward.)

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "Scaffold GNOME Shell extension skeleton"
```

---

## Task 2: CPU & RAM metrics library

**Files:**
- Create: `extension/lib/procStats.js`
- Test: `extension/tests/procStats.test.js`
- Create: `extension/tests/assert.js`

**Interfaces:**
- Produces:
  - `parseCpuSnapshot(procStatFirstLine: string): { idle: number, total: number }`
  - `cpuPercentFromSnapshots(prev: {idle, total}, curr: {idle, total}): number` (0-100)
  - `parseMemInfo(procMeminfoText: string): { totalKb: number, availableKb: number }`
  - `memPercentFromMemInfo(meminfo: {totalKb, availableKb}): number` (0-100)
- Consumes: nothing (pure functions, no Shell APIs).

- [ ] **Step 1: Write `extension/tests/assert.js` helper**

Export `assertEqual(actual, expected, message)` that throws `Error(message + ": expected " + expected + " got " + actual)` when `actual !== expected`, and `assertClose(actual, expected, tolerance, message)` for float comparisons.

- [ ] **Step 2: Write the failing test**

```js
// extension/tests/procStats.test.js
import { parseCpuSnapshot, cpuPercentFromSnapshots, parseMemInfo, memPercentFromMemInfo } from '../lib/procStats.js';
import { assertEqual, assertClose } from './assert.js';

// /proc/stat "cpu" line: user nice system idle iowait irq softirq
const prevLine = 'cpu  100 0 50 850 0 0 0 0 0 0';
const currLine = 'cpu  120 0 60 870 0 0 0 0 0 0'; // +20 user, +10 system, +20 idle -> 30 busy / 50 total = 60%
const prev = parseCpuSnapshot(prevLine);
const curr = parseCpuSnapshot(currLine);
assertClose(cpuPercentFromSnapshots(prev, curr), 60, 0.01, 'cpu percent from deltas');

const meminfo = parseMemInfo('MemTotal:       16384000 kB\nMemAvailable:    4096000 kB\n');
assertEqual(meminfo.totalKb, 16384000, 'mem total');
assertEqual(meminfo.availableKb, 4096000, 'mem available');
assertClose(memPercentFromMemInfo(meminfo), 75, 0.01, 'mem percent used');

print('All procStats tests passed');
```

- [ ] **Step 3: Run test to verify it fails**

Run: `gjs extension/tests/procStats.test.js`
Expected: FAIL — module `../lib/procStats.js` not found.

- [ ] **Step 4: Implement `extension/lib/procStats.js`**

`parseCpuSnapshot` sums the 2nd–8th whitespace-separated fields on the line for `total`, and the 5th field (idle) for `idle`. `cpuPercentFromSnapshots` computes `100 * (1 - (curr.idle - prev.idle) / (curr.total - prev.total))`, returning `0` if `curr.total === prev.total` (no elapsed ticks, avoid division by zero). `parseMemInfo` reads `MemTotal:` and `MemAvailable:` lines (each `KEY: <number> kB`) via a regex per key. `memPercentFromMemInfo` returns `100 * (1 - availableKb / totalKb)`.

- [ ] **Step 5: Run test to verify it passes**

Run: `gjs extension/tests/procStats.test.js`
Expected: prints `All procStats tests passed`, exits 0.

- [ ] **Step 6: Commit**

```bash
git add extension/lib/procStats.js extension/tests/procStats.test.js extension/tests/assert.js
git commit -m "Add CPU/RAM metrics parsing with tests"
```

---

## Task 3: Network parsing, filtering & rate formatting

**Files:**
- Create: `extension/lib/netFilter.js`
- Create: `extension/lib/netStats.js`
- Create: `extension/lib/rateFormatter.js`
- Test: `extension/tests/netFilter.test.js`
- Test: `extension/tests/netStats.test.js`
- Test: `extension/tests/rateFormatter.test.js`

**Interfaces:**
- Consumes: `assertEqual`/`assertClose` from `extension/tests/assert.js` (Task 2).
- Produces:
  - `isPhysicalInterface(name: string, hasDevice: boolean): boolean`
  - `parseNetDev(procNetDevText: string): Map<string, {rxBytes: number, txBytes: number}>`
  - `combinedThroughputBytes(prevMap, currMap, isPhysicalFn): { rxBytesDelta: number, txBytesDelta: number }`
  - `formatByteRate(bytesPerSec: number): string`

- [ ] **Step 1: Write the failing test for `netFilter.js`**

```js
// extension/tests/netFilter.test.js
import { isPhysicalInterface } from '../lib/netFilter.js';
import { assertEqual } from './assert.js';

assertEqual(isPhysicalInterface('lo', false), false, 'loopback excluded');
assertEqual(isPhysicalInterface('docker0', false), false, 'docker bridge excluded');
assertEqual(isPhysicalInterface('veth1234', false), false, 'veth excluded');
assertEqual(isPhysicalInterface('wg0', false), false, 'wireguard excluded');
assertEqual(isPhysicalInterface('br-abc123', false), false, 'bridge excluded');
assertEqual(isPhysicalInterface('eth0', true), true, 'ethernet with device included');
assertEqual(isPhysicalInterface('wlan0', true), true, 'wifi with device included');
assertEqual(isPhysicalInterface('enp3s0', false), true, 'physical prefix included even without device flag');

print('All netFilter tests passed');
```

- [ ] **Step 2: Run test to verify it fails**

Run: `gjs extension/tests/netFilter.test.js`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement `extension/lib/netFilter.js`**

Export `VIRTUAL_PREFIXES = ['lo', 'docker', 'veth', 'br-', 'virbr', 'tun', 'tap', 'wg']` and `PHYSICAL_PREFIXES = ['en', 'wl', 'eth', 'wlan']`. `isPhysicalInterface(name, hasDevice)`: return `false` if `name` starts with any `VIRTUAL_PREFIXES` entry; else return `true` if `hasDevice` or `name` starts with any `PHYSICAL_PREFIXES` entry; else `false`.

- [ ] **Step 4: Run test to verify it passes**

Run: `gjs extension/tests/netFilter.test.js`
Expected: prints `All netFilter tests passed`, exits 0.

- [ ] **Step 5: Write the failing test for `netStats.js`**

```js
// extension/tests/netStats.test.js
import { parseNetDev, combinedThroughputBytes } from '../lib/netStats.js';
import { isPhysicalInterface } from '../lib/netFilter.js';
import { assertEqual } from './assert.js';

const sample = (eth0rx, eth0tx, dockerrx, dockertx) => `Inter-|   Receive                                                |  Transmit
 face |bytes    packets errs drop fifo frame compressed multicast|bytes    packets errs drop fifo colls carrier compressed
    lo:  100   1    0    0    0     0          0         0      100    1    0    0    0     0       0          0
  eth0: ${eth0rx}   5    0    0    0     0          0         0   ${eth0tx}    5    0    0    0     0       0          0
docker0: ${dockerrx}   2    0    0    0     0          0         0   ${dockertx}    2    0    0    0     0       0          0
`;

const prev = parseNetDev(sample(1000, 500, 9000, 9000));
const curr = parseNetDev(sample(3000, 1500, 19000, 19000)); // eth0 +2000rx/+1000tx, docker0 +10000/+10000 (must be excluded)
assertEqual(prev.get('eth0').rxBytes, 1000, 'prev eth0 rx parsed');
assertEqual(curr.get('eth0').txBytes, 1500, 'curr eth0 tx parsed');

const hasDevice = (name) => name === 'eth0';
const isPhysical = (name) => isPhysicalInterface(name, hasDevice(name));
const delta = combinedThroughputBytes(prev, curr, isPhysical);
assertEqual(delta.rxBytesDelta, 2000, 'only eth0 rx counted, docker0 excluded');
assertEqual(delta.txBytesDelta, 1000, 'only eth0 tx counted, docker0 excluded');

print('All netStats tests passed');
```

- [ ] **Step 6: Run test to verify it fails**

Run: `gjs extension/tests/netStats.test.js`
Expected: FAIL — module not found.

- [ ] **Step 7: Implement `extension/lib/netStats.js`**

`parseNetDev(text)`: skip the first two header lines, then for each remaining non-empty line split on `:` to get the interface name (trimmed) and the rest; split the rest on whitespace, taking field index 0 as `rxBytes` and field index 8 as `txBytes` (standard `/proc/net/dev` column order: receive bytes is column 1, transmit bytes is column 9 of the 16 data columns). Return a `Map`. `combinedThroughputBytes(prevMap, currMap, isPhysicalFn)`: for each key present in both maps where `isPhysicalFn(key)` is true, sum `(curr.rxBytes - prev.rxBytes)` and `(curr.txBytes - prev.txBytes)`; return the two totals. Treat a negative per-interface delta (counter reset) as `0` for that interface.

- [ ] **Step 8: Run test to verify it passes**

Run: `gjs extension/tests/netStats.test.js`
Expected: prints `All netStats tests passed`, exits 0.

- [ ] **Step 9: Write the failing test for `rateFormatter.js`**

```js
// extension/tests/rateFormatter.test.js
import { formatByteRate } from '../lib/rateFormatter.js';
import { assertEqual } from './assert.js';

assertEqual(formatByteRate(500), '500 B/s', 'bytes range');
assertEqual(formatByteRate(2048), '2.0 KB/s', 'KB range');
assertEqual(formatByteRate(5 * 1024 * 1024), '5.0 MB/s', 'MB range');

print('All rateFormatter tests passed');
```

- [ ] **Step 10: Run test to verify it fails**

Run: `gjs extension/tests/rateFormatter.test.js`
Expected: FAIL — module not found.

- [ ] **Step 11: Implement `extension/lib/rateFormatter.js`**

`formatByteRate(bytesPerSec)`: if `< 1024`, return `` `${Math.round(bytesPerSec)} B/s` ``; if `< 1024 * 1024`, return `` `${(bytesPerSec / 1024).toFixed(1)} KB/s` ``; else return `` `${(bytesPerSec / (1024 * 1024)).toFixed(1)} MB/s` ``.

- [ ] **Step 12: Run test to verify it passes**

Run: `gjs extension/tests/rateFormatter.test.js`
Expected: prints `All rateFormatter tests passed`, exits 0.

- [ ] **Step 13: Commit**

```bash
git add extension/lib/netFilter.js extension/lib/netStats.js extension/lib/rateFormatter.js extension/tests/netFilter.test.js extension/tests/netStats.test.js extension/tests/rateFormatter.test.js
git commit -m "Add network interface filtering, parsing, and rate formatting with tests"
```

---

## Task 4: Disk usage calculation

**Files:**
- Create: `extension/lib/diskUsage.js`
- Test: `extension/tests/diskUsage.test.js`

**Interfaces:**
- Consumes: `assertEqual` from `extension/tests/assert.js` (Task 2).
- Produces: `diskPercentFromSizes(totalBytes: number, freeBytes: number): number` (0-100). Unit-agnostic ratio — works whether fed raw blocks or bytes, but named for the bytes GIO's `filesystem::size`/`filesystem::free` attributes actually provide, which is what Task 6 reads.

- [ ] **Step 1: Write the failing test**

```js
// extension/tests/diskUsage.test.js
import { diskPercentFromSizes } from '../lib/diskUsage.js';
import { assertEqual } from './assert.js';

assertEqual(diskPercentFromSizes(1000, 250), 75, 'normal usage percent');
assertEqual(diskPercentFromSizes(0, 0), 0, 'zero total size does not throw or divide by zero');

print('All diskUsage tests passed');
```

- [ ] **Step 2: Run test to verify it fails**

Run: `gjs extension/tests/diskUsage.test.js`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement `extension/lib/diskUsage.js`**

`diskPercentFromSizes(totalBytes, freeBytes)`: return `0` if `totalBytes === 0`; otherwise return `100 * (1 - freeBytes / totalBytes)`.

- [ ] **Step 4: Run test to verify it passes**

Run: `gjs extension/tests/diskUsage.test.js`
Expected: prints `All diskUsage tests passed`, exits 0.

- [ ] **Step 5: Commit**

```bash
git add extension/lib/diskUsage.js extension/tests/diskUsage.test.js
git commit -m "Add disk usage ratio calculation with zero-total edge case handled"
```

---

## Task 5: Ring buffer & widget UI

**Files:**
- Create: `extension/lib/ringBuffer.js`
- Test: `extension/tests/ringBuffer.test.js`
- Create: `extension/lib/widget.js`
- Create: `extension/stylesheet.css`

**Interfaces:**
- Consumes: `assertEqual` from `extension/tests/assert.js` (Task 2).
- Produces:
  - `RingBuffer` class: `constructor(capacity: number)`, `push(value: number): void`, `toArray(): number[]` (oldest-first, length ≤ capacity).
  - `buildMetricRow(label: string): { actor: St.BoxLayout, valueLabel: St.Label, sparkline: St.DrawingArea, history: RingBuffer }` — one row (icon/label + numeric value + sparkline), capacity 60.
  - `buildOverlayWidget(): { actor: St.BoxLayout, rows: { cpu, ram, disk, net } }` where each of `cpu`/`ram`/`disk`/`net` is a row object from `buildMetricRow`.
  - `updateSparkline(row, newValue: number): void` — pushes to `row.history` and redraws `row.sparkline`.

- [ ] **Step 1: Write the failing test for `ringBuffer.js`**

```js
// extension/tests/ringBuffer.test.js
import { RingBuffer } from '../lib/ringBuffer.js';
import { assertEqual } from './assert.js';

const buf = new RingBuffer(3);
buf.push(1); buf.push(2);
assertEqual(JSON.stringify(buf.toArray()), JSON.stringify([1, 2]), 'under capacity keeps insertion order');
buf.push(3); buf.push(4);
assertEqual(JSON.stringify(buf.toArray()), JSON.stringify([2, 3, 4]), 'over capacity drops oldest');

print('All ringBuffer tests passed');
```

- [ ] **Step 2: Run test to verify it fails**

Run: `gjs extension/tests/ringBuffer.test.js`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement `extension/lib/ringBuffer.js`**

`RingBuffer` backed by a plain array; `push` appends then, if `length > capacity`, removes from the front with `shift()`; `toArray` returns a shallow copy.

- [ ] **Step 4: Run test to verify it passes**

Run: `gjs extension/tests/ringBuffer.test.js`
Expected: prints `All ringBuffer tests passed`, exits 0.

- [ ] **Step 5: Write `extension/stylesheet.css`**

Define `.monitor-overlay-box` (dark translucent rounded rectangle: `background-color: rgba(20, 20, 20, 0.72); border-radius: 10px; padding: 8px 10px;`), `.monitor-overlay-label` (small light text, `font-size: 11px; color: #e8e8e8;`), `.monitor-overlay-value` (`font-size: 11px; color: #9fd9ff; font-weight: bold;`).

- [ ] **Step 6: Implement `extension/lib/widget.js`**

Using `St`, `Clutter`, and `Cairo` (via `St.DrawingArea`'s `repaint` signal): `buildMetricRow(label)` creates an `St.BoxLayout` (horizontal) containing an `St.Label` for `label` (style class `monitor-overlay-label`), an `St.Label` for the live value (style class `monitor-overlay-value`), and an `St.DrawingArea` ~48×16px for the sparkline. `updateSparkline(row, newValue)` pushes `newValue` into `row.history`, sets the value label text, and calls `row.sparkline.queue_repaint()`; the `repaint` handler normalizes `row.history.toArray()` to the drawing area's height and strokes a line path with Cairo. `buildOverlayWidget()` creates a vertical `St.BoxLayout` with style class `monitor-overlay-box` containing four rows (`CPU`, `RAM`, `DISK`, `NET`), returning the container actor plus the four row objects.

- [ ] **Step 7: Manual verification**

This module has no automated UI test (no Shell runtime outside GNOME Shell itself). Verification happens in Task 6, once `extension.js` can actually display the widget.

- [ ] **Step 8: Commit**

```bash
git add extension/lib/ringBuffer.js extension/tests/ringBuffer.test.js extension/lib/widget.js extension/stylesheet.css
git commit -m "Add ring buffer and overlay widget UI construction"
```

---

## Task 6: Extension wiring — sampling loop, chrome overlay, lifecycle

**Files:**
- Modify: `extension/extension.js`

**Interfaces:**
- Consumes: `parseCpuSnapshot`, `cpuPercentFromSnapshots`, `parseMemInfo`, `memPercentFromMemInfo` (Task 2); `parseNetDev`, `combinedThroughputBytes`, `isPhysicalInterface` (Task 3); `formatByteRate` (Task 3); `diskPercentFromSizes` (Task 4); `buildOverlayWidget`, `updateSparkline` (Task 5).
- Produces: a working overlay visible on the primary monitor, click-through, hidden during fullscreen, with clean `enable()`/`disable()` lifecycle for later tasks (prefs in Task 8, overview/lock in Task 7) to extend.

- [ ] **Step 1: Implement sampling and display in `enable()`**

In `enable()`: build the widget via `buildOverlayWidget()`, add its actor to the Shell with `Main.layoutManager.addChrome(actor, { affectsInputRegion: false, trackFullscreen: true })`, position it in the top-right corner of the primary monitor's work area (read `Main.layoutManager.primaryMonitor`), and start a `GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 1, () => { this._tick(); return GLib.SOURCE_CONTINUE; })`, storing the source id on `this._timeoutId`. Track a tick counter so disk usage (read via `Gio.File.new_for_path('/').query_filesystem_info('filesystem::*')` or `GLib.statvfs`-equivalent) is only sampled every 5th tick. `_tick()` reads `/proc/stat` and `/proc/meminfo` (via `GLib.file_get_contents`), computes CPU%/RAM% against the previous sample stored on `this`, reads `/proc/net/dev` and computes combined throughput against the previous sample, and calls `updateSparkline` for each row with the new value (for net, convert bytes-delta to bytes/sec using the 1s tick interval and display via `formatByteRate`).

- [ ] **Step 2: Implement clean teardown in `disable()`**

In `disable()`: if `this._timeoutId` is set, `GLib.source_remove(this._timeoutId)` and clear it; remove the widget actor from chrome with `Main.layoutManager.removeChrome(actor)` and destroy it; clear all stored previous-sample state (`this._prevCpu`, `this._prevNet`, etc.) so a later `enable()` starts fresh rather than diffing against stale data.

- [ ] **Step 3: Manual verification — basic display**

Run:
```bash
gnome-extensions disable monitor-overlay@ikatsarov.dev
gnome-extensions enable monitor-overlay@ikatsarov.dev
```
Expected: a small translucent box appears in the top-right corner showing CPU/RAM/DISK/NET rows with numbers that update roughly once per second and sparklines that animate. Clicking through the widget onto an app window underneath still focuses/interacts with that window (confirms click-through).

- [ ] **Step 4: Manual verification — lifecycle (Review Focus)**

Run:
```bash
for i in 1 2 3; do gnome-extensions disable monitor-overlay@ikatsarov.dev; sleep 1; gnome-extensions enable monitor-overlay@ikatsarov.dev; sleep 1; done
journalctl --user -b --no-pager | grep -i monitor-overlay | tail -20
```
Expected: exactly one overlay widget visible after the loop (not stacked/duplicated), and no repeated `GLib-CRITICAL` or "source already removed" warnings in the log, confirming timers and the widget are fully torn down on each `disable()`.

- [ ] **Step 5: Manual verification — fullscreen auto-hide**

Open any app fullscreen (e.g. a video player or `Escape`-free fullscreen browser window).
Expected: the overlay disappears while the window is fullscreen and reappears when it exits fullscreen, with no action needed from `extension.js` beyond `trackFullscreen: true`.

- [ ] **Step 6: Commit**

```bash
git add extension/extension.js
git commit -m "Wire sampling loop and chrome overlay into extension lifecycle"
```

---

## Task 7: Overview & lock-screen visibility handling

**Files:**
- Modify: `extension/extension.js`

**Interfaces:**
- Consumes: the widget actor and `enable()`/`disable()` structure from Task 6.
- Produces: the overlay hides while the Activities overview is open or the screen is locked, and reappears automatically, without flicker on rapid toggling.

- [ ] **Step 1: Implement overview hide/show**

In `enable()`, connect to `Main.overview`'s `'showing'` and `'hiding'` signals, storing the handler ids (e.g. `this._overviewShowId`, `this._overviewHideId`). On `'showing'`, hide the widget actor (`actor.hide()`); on `'hiding'`, show it again (`actor.show()`) — unless the lock screen is currently active (see Step 2), in which case stay hidden.

- [ ] **Step 2: Implement lock-screen hide/show**

Connect to `Main.sessionMode`'s `'updated'` signal (or `Main.screenShield`'s `'locked'`/`'unlocked'` signals, whichever is available on this Shell version per inspection during implementation), storing the handler id as `this._sessionModeId`. Track lock state on `this._isLocked`; hide the widget when locked, show it again when unlocked (unless the overview is currently open).

- [ ] **Step 3: Implement teardown of these handlers in `disable()`**

Disconnect `this._overviewShowId`/`this._overviewHideId` from `Main.overview` and `this._sessionModeId` from whichever source Step 2 used, alongside the existing Task 6 teardown.

- [ ] **Step 4: Manual verification — overview (Review Focus)**

Rapidly press the `Super` key (or click "Activities") to open and close the overview 5+ times in a row.
Expected: the overlay disappears each time the overview opens and reliably reappears each time it closes — never stuck hidden, never flickering while the overview is open.

- [ ] **Step 5: Manual verification — lock screen**

Lock the screen (`Super+L`), wait a few seconds, unlock.
Expected: overlay is hidden while locked, reappears immediately after unlocking.

- [ ] **Step 6: Commit**

```bash
git add extension/extension.js
git commit -m "Hide overlay during Activities overview and lock screen"
```

---

## Task 8: Preferences — position, opacity, metric toggles

**Files:**
- Create: `extension/schemas/org.gnome.shell.extensions.monitor-overlay.gschema.xml`
- Create: `extension/prefs.js`
- Modify: `extension/extension.js`
- Modify: `extension/metadata.json`

**Interfaces:**
- Consumes: the widget actor from Task 6/7.
- Produces: a GNOME Shell "Extension Settings" preferences window with a corner picker, an opacity slider, and four metric-visibility toggles (CPU/RAM/DISK/NET), all backed by GSettings and applied live.

- [ ] **Step 1: Write the GSettings schema**

`org.gnome.shell.extensions.monitor-overlay.gschema.xml` defines schema id `org.gnome.shell.extensions.monitor-overlay`, path `/org/gnome/shell/extensions/monitor-overlay/`, with keys: `corner` (string enum `top-right`/`top-left`/`bottom-right`/`bottom-left`, default `top-right`), `opacity` (double, range 0.3–1.0, default 0.72), `show-cpu`/`show-ram`/`show-disk`/`show-net` (boolean, default `true` each).

- [ ] **Step 2: Add `settings-schema` to `extension/metadata.json`**

Add `"settings-schema": "org.gnome.shell.extensions.monitor-overlay"`.

- [ ] **Step 3: Compile and verify the schema**

Run: `glib-compile-schemas extension/schemas/`
Expected: produces `extension/schemas/gschemas.compiled` with no errors.

- [ ] **Step 4: Implement `extension/prefs.js`**

Export a default class extending `ExtensionPreferences` with `fillPreferencesWindow(window)` that builds an `Adw.PreferencesPage` with: a dropdown (`Adw.ComboRow` or `Gtk.DropDown`) bound to the `corner` key, a slider (`Adw.SpinRow` or `Gtk.Scale`) bound to `opacity`, and four switches (`Adw.SwitchRow`) bound to `show-cpu`/`show-ram`/`show-disk`/`show-net`, each via `settings.bind(key, widget, property, Gio.SettingsBindFlags.DEFAULT)`.

- [ ] **Step 5: Wire live settings into `extension.js`**

In `enable()`, obtain `this.getSettings()`, read `corner`/`opacity`/`show-*` to set initial state, and connect to the settings' `'changed'` signal (stored as `this._settingsChangedId`) to: reposition the widget when `corner` changes, set `actor.opacity` (0-255 scale) when `opacity` changes, and show/hide the corresponding row when a `show-*` key changes — all without requiring re-enabling the extension. Disconnect `this._settingsChangedId` in `disable()`.

- [ ] **Step 6: Manual verification — live preference changes (Review Focus)**

Run: `gnome-extensions prefs monitor-overlay@ikatsarov.dev`
Change the corner, drag the opacity slider, and toggle a metric off/on.
Expected: the overlay moves to the newly selected corner, visibly changes translucency, and the toggled metric row appears/disappears — all without closing the preferences window or restarting the extension.

- [ ] **Step 7: Commit**

```bash
git add extension/schemas extension/prefs.js extension/extension.js extension/metadata.json
git commit -m "Add live-applied preferences for position, opacity, and visible metrics"
```

---

## Task 9: Packaging — install script, README, changelog

**Files:**
- Create: `install.sh`
- Create: `README.md`
- Modify: `CHANGELOG.md`

**Interfaces:**
- Consumes: the finished `extension/` directory from Tasks 1–8.
- Produces: a one-command local install path for this or another machine.

- [ ] **Step 1: Write `install.sh`**

A bash script (`set -euo pipefail`) that: symlinks `extension/` to `~/.local/share/gnome-shell/extensions/monitor-overlay@ikatsarov.dev` (removing any existing symlink/directory at that path first), runs `glib-compile-schemas` against the `schemas/` directory, and runs `gnome-extensions enable monitor-overlay@ikatsarov.dev`, printing a note that a Wayland session may need to log out/in once if the extension was never loaded before.

- [ ] **Step 2: Run the install script end-to-end**

Run: `bash install.sh`
Expected: completes with no errors; `gnome-extensions info monitor-overlay@ikatsarov.dev` reports it as enabled.

- [ ] **Step 3: Write `README.md`**

Cover: what the extension does, the install command (`bash install.sh`), how to open preferences (`gnome-extensions prefs monitor-overlay@ikatsarov.dev`), how to run the unit tests (`for f in extension/tests/*.test.js; do gjs "$f"; done`), and the one Wayland caveat from Step 1.

- [ ] **Step 4: Update `CHANGELOG.md`**

Add an `Unreleased`/dated entry summarizing: initial release of the always-on-screen CPU/RAM/disk/network overlay extension for GNOME Shell, with live preferences and fullscreen/overview/lock-screen auto-hide.

- [ ] **Step 5: Final commit**

```bash
git add install.sh README.md CHANGELOG.md
git commit -m "Add install script, README, and changelog for v1 release"
```

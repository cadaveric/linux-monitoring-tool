# Changelog

## Unreleased — 2026-12-22

- Initial release: a GNOME Shell extension that overlays a small,
  always-visible, click-through widget showing live CPU, RAM, disk, and
  network throughput with sparklines, anchored to a screen corner on the
  primary monitor.
- Auto-hides while any window is fullscreen, the Activities overview is
  open, or the screen is locked.
- Preferences (corner, opacity, which metrics are shown) apply live via
  GSettings, no re-enable required.
- `install.sh` for a one-command local install; unit tests for all pure
  logic (metric parsing, network interface filtering, rate formatting,
  disk usage, sparkline ring buffer) run directly under `gjs`, no GNOME
  Shell required.
- Post-implementation review fixes: `St.BoxLayout` was constructed with a
  `vertical` property that doesn't exist on GNOME Shell 48+ (only
  `orientation` does) — this would have thrown immediately on `enable()`
  and is caught by a new static GI-introspection test
  (`widgetGiProps.test.js`) that needs no live Shell. Also: sparklines
  for CPU/RAM/disk now scale to a fixed 0-100 instead of the visible
  window's max (was making idle activity look dramatic); missing row
  spacing/fixed widths that caused visible per-tick jitter; network
  throughput now uses real elapsed time
  (`GLib.get_monotonic_time()`) instead of assuming an exact 1-second
  tick, so it can't report a phantom spike after a delayed tick or a
  suspend/resume gap; a single transient `/proc` read failure no longer
  permanently kills the sampling timer (wrapped in try/catch); two
  unguarded divisions/array-indexes that could produce `NaN` and corrupt
  a sparkline's 60-sample window are now guarded; the overlay's
  overview/lock-screen hide now uses opacity instead of `actor.visible`,
  since `trackFullscreen: true` makes `LayoutManager` the sole owner of
  `.visible` and was silently overriding the hide; repositions on
  monitor changes (was stranding itself after a resolution/dock change).

- First live-Shell load (after the user rebooted): `gnome-extensions info`
  reported `State: ERROR`. `journalctl` showed
  `Error: Unrecognized parameter "affectsInputRegion"` from
  `Main.layoutManager.addChrome()` — this Shell version's `addChrome()`
  only accepts `trackFullscreen`/`affectsStruts` (confirmed via
  `gresource extract` of `layout.js`), so the extension errored out
  before building the widget. Fixed by dropping the invalid parameter;
  click-through doesn't need one here since every St widget used
  defaults `reactive` to `false` already (confirmed via GObject property
  introspection), which is what actually makes Clutter pass pointer
  events through to the window below.

The `addChrome()` fix was confirmed working after the user logged back
in: the corner widget rendered. Their feedback at that point was on
looks, not errors — "it doesn't look cool" — which is what prompted the
redesign below, not a defect in the fix itself.

## Unreleased — 2026-12-23

- Redesign: replaced the small corner overlay with a full-width second
  top bar, stacked directly below GNOME's own panel and reserving real
  screen space (`affectsStruts: true`), per the user's explicit request
  after seeing v1 live ("doesn't look cool... create a second bar at the
  top... willing to sacrifice some space... windows resize to make room
  below it"). Metrics are now pill-style cards centered in a horizontal
  row. Removed the now-meaningless `corner` preference.

- Fixed the bar floating below a gap with desktop icons behind it. It was
  offset by `Main.panel.height`, but Dash to Panel had moved the panel to
  the bottom, and `LayoutManager._updateRegions()` creates no strut for a
  full-width actor that doesn't touch a screen edge. The bar is now pinned
  to the monitor's top edge.
- Fixed labels being shortened ("C...", "RA..."): removed the fractional
  `letter-spacing` and disabled ellipsizing.
- Restyled: solid 32px bar without pills, percent units, and one color per
  metric with filled sparklines on a faint track. Default opacity is 1.0.

- Metrics are clickable and open a details panel (`lib/details.js`,
  `lib/detailsMenu.js`). Process data is read by a subprocess, only while a
  panel is open, so it never blocks the Shell.
- Replaced the `opacity` setting with `transparency` (0-100%), which affects
  only the bar's background, so text and graphs stay readable.
- Fixed the preferences window, which never opened: `prefs.js` imported from
  a resource path that doesn't exist.
- Fixed digits sometimes looking smudged at 2x scaling. A label's redraw
  area started half a logical pixel below the top of its digits, leaving a
  row of the old value behind. The whole bar is now redrawn on each update.
- Disk usage now matches `df` (blocks reserved for root no longer count as
  used).

- Added GPU, fan and battery metrics with details panels, found at startup
  in sysfs (`lib/sensors.js`) and hidden when the hardware isn't there. GPU
  load is AMD-only for now. On integrated GPUs the power sensor covers the
  whole chip.
- NVMe temperatures take about 30 ms to read, so they are read only in a
  subprocess, never in the Shell.
- Values turn red for a hot CPU, nearly full RAM or disk, or a low battery.
- Tightened spacing so that all seven metrics fit in about 1375 logical pixels.
  Narrower screens need some metrics turned off.

- DISK now shows live read plus write speed. It used to show space used,
  which barely moves (1% is about 9 GB here) and looked frozen. Space used
  is in the panel and still turns the value red at 90%.

- Added the MIT license and README screenshots.

- Right-clicking the bar opens a menu (`lib/barMenu.js`) with a transparency
  slider, a switch per metric and "Bar settings…", which was removed from the
  metric panels. Empty parts of the bar therefore no longer let clicks through.
- New settings: bar color and height, text size, alignment, spacing, names,
  graphs and graph width, metric order and colors, update interval, °C/°F,
  bytes/bits, warning limits, and a reset button. Graphs are hidden if the
  bar would not fit the screen.
- `shell-version` now starts at 49, where `Clutter.ClickGesture` appeared.
  Older versions were listed before, but had never been tested.

- The bar no longer covers GNOME's top panel. It finds the panels and docks
  that reserve space on its edge (`lib/placement.js`) and sits next to them.
  An invisible actor reserves the space for both. For an auto-hiding
  Dash to Dock or Ubuntu Dock it uses the size that the dock publishes.
- The update timer now stops on logout, which used to log warnings.
- Added a Top/Bottom position setting.
- The network panel shows the public IP, and lists private addresses apart from
  those of Docker, VPNs and other virtual networks (IPv4 only). The public IP
  comes from `api.ipify.org`, asked only when the panel opens. The new
  `show-public-ip` setting (on by default) turns that off.
- The network panel shows Wi-Fi signal strength and link speed while it is
  open. Wi-Fi values come from NetworkManager over D-Bus (signal in percent, and
  the current sending rate, which can lag a few seconds); wired speed comes from
  `/sys/class/net/<name>/speed`. Rows without a value are hidden, and nothing
  triggers a Wi-Fi scan. The wired row is untested on real hardware.

### Handoff — outstanding work

Verified in an isolated headless GNOME Shell 51 (2944x1840 at 2x, with Dash
to Panel at the bottom): the work area, a maximized window, and the desktop
icons window all start at y=32, and no label is ellipsized. To repeat this
without logging out, run `gnome-shell --headless --no-x11
--virtual-monitor 2944x1840` under `dbus-run-session` with a separate HOME,
XDG directories, and a short XDG_RUNTIME_DIR.

Also verified there with simulated clicks: opening and closing every
panel, the settings window and slider, hiding and restoring around the
overview and fullscreen, and repeated disable/enable.

Bar placement was verified at the top and bottom with: plain GNOME, Ubuntu's
default left dock, a fixed and an auto-hiding bottom dock, Dash to Panel at
the bottom and at the top, and Dash to Panel turned on and off while running.
An auto-hiding Dash to Panel was not tested.

Still to check in the real session after a logout/login: that the smudged
digits are gone (screenshots repaint everything, so they can't show it), and
locking and unlocking the screen.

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

### Handoff — outstanding work

**This redesign has not been live-tested yet** — it needs the same
one-time logout/login as any other `extension/*.js` edit (GNOME Shell
caches the module after first import; editing files and re-running
`enable`/`disable` does not pick up changes). After the next
logout/login:

1. `gnome-extensions enable monitor-overlay@ikatsarov.dev`, then
   `gnome-extensions info monitor-overlay@ikatsarov.dev` — look for
   `State: Active`, not `ERROR`.
2. Confirm a full-width bar appears just below the real top panel,
   reserving space (windows should start below it, not under it), with
   all four metric cards rendering and updating.
3. Confirm clicking through the bar still reaches whatever is visually
   behind it (there's nothing behind it now that it's a real strut, but
   confirm it doesn't intercept clicks on the real panel or anything
   adjacent).
4. Toggle `disable`/`enable` a few times and check `journalctl --user -b
   | grep -i monitor-overlay` for no repeated warnings.
5. Open a fullscreen window, the Activities overview, and lock the
   screen — the bar should hide and reliably restore each time.
6. `gnome-extensions prefs monitor-overlay@ikatsarov.dev` — opacity and
   metric toggles should apply live.

If `State: ERROR` appears, check `journalctl --user -b | grep -i
monitor-overlay` for the stack trace and extract the real Shell source
to check the exact API in question:
`gresource extract /usr/lib/gnome-shell/libshell-51.so <path>` — this
has already caught two real API mismatches (`St.BoxLayout`'s
`vertical` property, and `addChrome()`'s `affectsInputRegion`) that no
static check found.

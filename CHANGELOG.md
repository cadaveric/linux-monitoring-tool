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

### Handoff — outstanding work

**Live-in-Shell verification is still in progress.** GNOME Shell caches
an extension's JS after the first import for the session, so the
`addChrome()` fix above needs **one more logout/login** before it can be
tested — editing the file and re-running `enable`/`disable` after the
reboot did not pick it up (confirmed: the journal kept showing the old,
pre-fix error with its original timestamp). This is the same
caching behavior documented in `README.md`'s Wayland caveat, now directly
observed rather than just reasoned about.

Two real bugs have now been caught this way that no static check could
have found (`St.BoxLayout`'s `vertical` property in review, and this
`addChrome()` parameter after the reboot) — treat anything not yet
exercised live as "should work, not yet proven." After the next
logout/login:

1. `gnome-extensions enable monitor-overlay@ikatsarov.dev`, then
   `gnome-extensions info monitor-overlay@ikatsarov.dev` — look for
   `State: Active`, not `ERROR`.
2. Confirm the overlay actually renders (labels, sparklines, CPU/RAM/disk/net
   all updating) and that clicking through it still reaches the window
   underneath.
3. Toggle `disable`/`enable` a few times in a row and check
   `journalctl --user -b | grep -i monitor-overlay` for no repeated
   warnings (stray timers / duplicate widgets).
4. Open a fullscreen window, the Activities overview, and lock the
   screen — each should hide the overlay and reliably restore it.
5. `gnome-extensions prefs monitor-overlay@ikatsarov.dev` and confirm the
   corner, opacity, and metric-visibility toggles apply without
   restarting the extension.

If `State: ERROR` persists, re-check `journalctl --user -b | grep -i
monitor-overlay` for a new stack trace — there may be a fourth
Shell-API mismatch of the same kind, and the fix pattern is the same:
`gresource extract /usr/lib/gnome-shell/libshell-51.so <path>` to read
the real source GNOME Shell is running, rather than guessing.

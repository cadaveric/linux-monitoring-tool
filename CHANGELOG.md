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

### Handoff — outstanding work

**Live-in-Shell verification has not been done yet.** GNOME Shell on
Wayland only picks up a brand-new extension directory, and re-imports
edited extension JS, after a full logout/login — this was confirmed
during implementation (`gnome-extensions list` doesn't see the extension
at all pre-login) but intentionally deferred to a single logout/login
rather than doing it mid-implementation (see
`.superpowers/sdd/2026-12-22-system-monitor-overlay/progress.md` for the
full reasoning). The Critical bug this review found (`St.BoxLayout`'s
`vertical` property) is proof that a live load can surface defects no
static check catches — treat the current state as "should work, not yet
proven" until someone does the following once, after logging back in:

1. `gnome-extensions enable monitor-overlay@ikatsarov.dev`
2. Confirm the overlay actually renders (labels, sparklines, CPU/RAM/disk/net
   all updating).
3. Toggle `disable`/`enable` a few times in a row and check
   `journalctl --user -b | grep -i monitor-overlay` for no repeated
   warnings (stray timers / duplicate widgets).
4. Open a fullscreen window, the Activities overview, and lock the
   screen — each should hide the overlay and reliably restore it.
5. `gnome-extensions prefs monitor-overlay@ikatsarov.dev` and confirm the
   corner, opacity, and metric-visibility toggles apply without
   restarting the extension.

No code changes should be needed for this to work, but if something
doesn't render or behave as expected, that is exactly the class of bug
this handoff note exists to flag.

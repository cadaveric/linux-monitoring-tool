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

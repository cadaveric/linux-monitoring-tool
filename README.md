# System Monitor Overlay

An always-visible, click-through GNOME Shell overlay showing live CPU, RAM,
disk, and network stats with sparklines — similar in spirit to a Windows
PowerToys widget, built natively for GNOME on Wayland.

- Sits in a screen corner (configurable), translucent, never steals mouse
  clicks.
- Auto-hides during fullscreen apps, the Activities overview, and the lock
  screen.
- Position, opacity, and which metrics are shown are configurable live,
  without restarting the extension.

## Install

```bash
bash install.sh
```

This symlinks `extension/` into
`~/.local/share/gnome-shell/extensions/monitor-overlay@ikatsarov.dev`,
compiles the GSettings schema, and enables the extension.

**Wayland caveat:** GNOME Shell only picks up a brand-new extension
directory after a full logout/login — it can't reload in place the way
X11 sessions can with `Alt+F2 r`. If `install.sh` reports it couldn't
enable the extension yet, log out and back in once, then run:

```bash
gnome-extensions enable monitor-overlay@ikatsarov.dev
```

This is a one-time step the first time the extension is installed; later
updates to the extension's files take effect on the next normal
enable/disable or login, no logout required.

## Preferences

```bash
gnome-extensions prefs monitor-overlay@ikatsarov.dev
```

Change the corner, opacity, and which of CPU/RAM/disk/network are shown.

## Running the tests

The pure logic modules (metric parsing, network filtering, rate
formatting, disk usage, the sparkline ring buffer) have unit tests that
run directly under GJS, no GNOME Shell required:

```bash
for f in extension/tests/*.test.js; do gjs --module "$f"; done
```

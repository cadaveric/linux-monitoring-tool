# System Monitor Overlay

An always-visible GNOME Shell bar showing live CPU, GPU, RAM, disk, network,
fan and battery stats with sparklines — similar in spirit to a Windows PowerToys widget, built natively for GNOME on Wayland.

![The bar, showing CPU, GPU, RAM, disk, network, fan and battery](docs/images/bar.png)

Click a metric for details, or right-click the bar to change it:

<p>
  <img src="docs/images/cpu-panel.png" width="270" alt="Processor panel with load per core, temperature and top processes">
  <img src="docs/images/cooling-panel.png" width="270" alt="Cooling panel with fan speeds and temperatures">
  <img src="docs/images/bar-menu.png" width="270" alt="Right-click menu with a transparency slider and a switch for each metric">
</p>

- A slim bar at the top or bottom of the primary monitor. It reserves its
  space, so windows and desktop icons don't go under it.
- Sits next to GNOME's panel, Dash to Panel or a dock if one is on the same
  edge, and moves when they do. An auto-hiding Dash to Panel on the same edge
  slides over the bar.
- Auto-hides during fullscreen apps, the Activities overview, and the lock
  screen.
- Click a metric for details: per-core load, temperature and top processes
  for the CPU, and similar panels for the rest.
- The network panel shows Wi-Fi signal strength and link speed. For Wi-Fi this
  is the current sending speed, which changes all the time; for a cable it is
  the speed of the connection. Values that aren't available are hidden.
- It also shows your public IP, private IPs, and the addresses of
  Docker, VPNs and other virtual networks. To find the public IP it asks
  [api.ipify.org](https://www.ipify.org) each time you open the panel. You can
  turn this off in the settings; the extension makes no other requests.
- Right-click the bar to change its transparency, switch metrics on or off,
  or open the settings.
- DISK shows read plus write speed; space used is in its panel.
- A value turns red when it needs attention. By default: CPU at 95 °C, RAM or disk 90%
  full, or battery at 15% and discharging.
- GPU, fans and battery appear only if the kernel reports them. GPU load
  currently needs an AMD GPU (`gpu_busy_percent`).
- Colors, size, layout, metric order, units, update speed and warning limits
  are configurable, and changes apply immediately.
- Needs GNOME Shell 49 or newer. Tested on 51.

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

GNOME Shell imports an extension's JavaScript only once per session and
caches the module, so **code changes under `extension/` also require a
logout/login to take effect** — re-enabling the extension re-runs the
already-cached `enable()`, it does not re-import edited files. Only
`stylesheet.css` and GSettings-backed preference values apply live on a
simple re-enable.

## Preferences

```bash
gnome-extensions prefs monitor-overlay@ikatsarov.dev
```

Or right-click the bar and choose "Bar settings…".

## Running the tests

The pure logic modules (metric parsing, network filtering, rate
formatting, disk usage, the sparkline ring buffer) have unit tests that
run directly under GJS, no GNOME Shell process required. Two of them
(`widgetGiProps.test.js`, `updateSparkline.test.js`) import `gi://St` to
check the widget code's GObject property usage via introspection, which
needs the Shell's own typelib/library paths since they aren't on GJS's
default search path outside a running Shell:

```bash
export GI_TYPELIB_PATH=/usr/lib/gnome-shell:/usr/lib/x86_64-linux-gnu/mutter-51
export LD_LIBRARY_PATH=/usr/lib/gnome-shell:/usr/lib/x86_64-linux-gnu/mutter-51
for f in extension/tests/*.test.js; do gjs --module "$f"; done
```

(Adjust the mutter path for your distro/architecture if it differs —
check with `find /usr/lib* -iname 'Meta-*.typelib'`.)

## License

[MIT](LICENSE)

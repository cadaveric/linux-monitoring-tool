# Design: Always-On-Screen System Monitor Overlay (GNOME Shell extension)

Date: 2026-12-22
Status: Draft — pending approval

## Intent

The user wants a PowerToys-style system monitor for their Ubuntu/GNOME
desktop: CPU, RAM, disk, and network speed, always visible on screen,
shown elegantly, without interrupting normal desktop use. Unlike a panel
indicator (click to see a dropdown), the widget itself must be visible at
all times, like a conky skin or a macOS menu-bar "Stats" HUD — but built
natively for GNOME rather than hacked on top of X11/XWayland
compatibility shims.

## Goals

- A small overlay widget, always on screen, showing live CPU usage, RAM
  usage, disk usage, and network throughput (down/up).
- Visually unobtrusive: translucent, minimal, doesn't compete for
  attention.
- Never intercepts mouse clicks — it sits over the desktop but the user
  can click straight through it to whatever is underneath.
- Hides itself automatically when a window goes fullscreen (video,
  game, presentation) so it never gets in the way.
- Negligible overhead: the monitor must not itself become a noticeable
  CPU/RAM consumer.
- Runs automatically every session once installed — no separate
  autostart entry to manage.

## Non-goals

- Not a historical-analytics dashboard (no multi-hour graphs, no
  logging to disk, no alerting/thresholds). It's a live glance, like
  the Windows widget it's modeled on.
- Not cross-desktop-environment. This targets GNOME Shell specifically
  (confirmed: Ubuntu 26.10, GNOME Shell 51, Wayland). Not expected to
  work unmodified on KDE/Xfce/etc.
- Not a full GUI settings app. A small GNOME Shell "extension
  preferences" panel (position, opacity, which metrics show) is
  in scope; a elaborate configuration UI is not.
- Not runtime mouse-drag repositioning in v1 — position is chosen via
  preferences, not dragged interactively (click-through makes dragging
  awkward anyway).

## Anti-goals

Would count as a failure even if it technically runs:

- It becomes visually heavy or draws attention to itself instead of
  fading into the background.
- It ever steals a click or interferes with interacting with windows
  underneath it.
- It measurably drains CPU/battery on its own.
- It breaks silently on the next GNOME point release because it poked
  at unstable Shell internals it didn't need to.

## Constraints

- GNOME Shell 51 on Wayland (Mutter). Confirmed by direct research
  (Dec 2026): Mutter still does not implement the `wlr-layer-shell`
  protocol that other Wayland compositors (Sway, Hyprland, KWin) use
  for this kind of overlay. The common workaround — `gtk-layer-shell`
  forced through XWayland — is an unsupported compatibility shim with
  known scaling and workspace-visibility quirks.
- Given that, the only robust, native way to get an always-visible,
  click-through, every-workspace overlay on this system is a GNOME
  Shell extension adding a widget directly to the Shell's own chrome
  layer (`Main.layoutManager.addChrome()`), written in GJS.
- Target the GNOME 45+ extension format (ES modules), since the
  installed version is 51.

## Approaches considered

1. **GNOME Shell extension (GJS), widget added via `addChrome()`.**
   Native to the compositor — no protocol workaround needed. Gets
   click-through (`affectsInputRegion: false`) and fullscreen-hiding
   (`trackFullscreen: true`) directly from the Shell API. Runs on every
   login automatically once enabled; no separate autostart mechanism.
   Tradeoff: written in GJS/JavaScript rather than Python, and tied to
   GNOME Shell's extension API, which can require small updates across
   GNOME major versions.
2. **Standalone GTK app forced through XWayland with `gtk-layer-shell`.**
   More familiar tooling (could use Python), isolated process. Rejected:
   depends on the unsupported XWayland workaround described above, with
   real scaling and workspace-visibility rough edges, for no offsetting
   benefit given the user is on GNOME specifically.
3. **Conky-style direct desktop drawing.** Rejected: conky's approach
   assumes X11 desktop-layer drawing, which is unreliable under a GNOME
   Wayland session.

**Chosen: Approach 1.** It's the only option that satisfies "always
visible, elegant, never abducts the experience" without fighting the
platform.

## What the widget shows and how (decided with the user / my calls)

Decided with the user:
- Always visible on screen (not a panel dropdown).
- Elegant, minimal, not intrusive — visual design left to me.
- Built from scratch visually (no specific reference skin to copy).

My calls, stated plainly so they're easy to correct:
- **Metrics shown:** CPU usage %, RAM usage %, disk usage % (root
  filesystem), network throughput (combined download/upload KB/s or
  MB/s, auto-scaled). Each with a small subtle sparkline (~60-sample
  rolling history) rather than bare numbers, for the "neat graph" feel
  without turning into a dashboard.
- **Placement:** fixed in a screen corner (default top-right), as a
  small translucent rounded panel roughly 180–220px wide. Position and
  opacity exposed as extension preferences so the user can change them
  without touching code, but not mouse-draggable in v1.
- **Click-through:** on by default (`affectsInputRegion: false`) — the
  widget never intercepts clicks, matching "not abducting the
  experience."
- **Fullscreen behavior:** auto-hides while any window is fullscreen
  (`trackFullscreen: true`), reappears when it ends.
- **Update cadence:** CPU/RAM/network sampled every 1s; disk usage every
  5s (it changes slowly, no need to poll it as often).
- **Data source:** read directly from `/proc` (`/proc/stat`,
  `/proc/meminfo`, `/proc/net/dev`) and `statvfs` for disk usage, via
  GJS's `GLib`/`Gio` file APIs. No spawning of external processes
  (`top`, `vmstat`, etc.) per tick — keeps the monitor's own overhead
  near zero.
- **Network scope:** combined throughput across active physical
  interfaces, excluding loopback — not a per-interface breakdown.
- **Multi-monitor:** shown on the primary monitor only by default.
- **Packaging:** a standard local GNOME Shell extension (installed
  under `~/.local/share/gnome-shell/extensions/<uuid>`), with an
  install script. No build step — plain GJS source files. Not published
  to extensions.gnome.org in v1.
- **Autostart:** inherent to being an enabled Shell extension — no
  separate systemd/autostart entry needed.
- **Screenshots / screen-shares:** confirmed with the user this is
  fine. Shell chrome actors render as part of the compositor's output,
  so the overlay will appear in screenshots and screen-share/recording
  — there's no layer-shell-style "exclude from capture" flag available
  here anyway, so this isn't something to engineer around.
- **Network interface filtering (my call):** "active physical
  interfaces" is implemented as a denylist by interface name prefix
  (`lo`, `docker`, `veth`, `br-`, `virbr`, `tun`, `tap`, `wg`) plus
  requiring the interface to have `/sys/class/net/<iface>/device`
  present (real hardware/driver-backed) OR be a recognized physical
  prefix (`en*`, `wl*`). This avoids double-counting veth/bridge pairs
  while still counting real wifi/ethernet throughput. VPN tunnels are
  excluded by default since they'd otherwise double-count traffic
  already counted on the underlying physical interface.
- **Visibility in Activities overview / lock screen (my call):** the
  widget hides while the Activities overview is open (redundant there,
  and avoids visually competing with the overview UI) and hides on the
  lock screen (avoids leaking live network/CPU activity to anyone
  glancing at a locked screen). It reappears automatically when either
  closes.

## Left to the builder

- Exact glyph/icon choice per metric vs. small inline SVGs.
- Exact color palette (will follow a tasteful minimal dark translucent
  look, legible against varied wallpapers).
- Corner padding, margins, and fade-transition easing.
- Sparkline history buffer length (~60 samples) and exact scaling logic
  for network throughput units (KB/s vs MB/s crossover).
- Manual verification approach (GNOME Shell extensions have no
  practical automated UI test harness; verification will be manual
  — enable the extension, observe behavior, check `journalctl
  --user -f` / looking glass for errors).

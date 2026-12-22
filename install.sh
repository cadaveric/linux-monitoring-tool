#!/usr/bin/env bash
set -euo pipefail

UUID="monitor-overlay@ikatsarov.dev"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
EXTENSIONS_DIR="$HOME/.local/share/gnome-shell/extensions"
TARGET="$EXTENSIONS_DIR/$UUID"

mkdir -p "$EXTENSIONS_DIR"
if [ -e "$TARGET" ] || [ -L "$TARGET" ]; then
    rm -rf "$TARGET"
fi
ln -s "$SCRIPT_DIR/extension" "$TARGET"
echo "Linked extension/ -> $TARGET"

glib-compile-schemas "$SCRIPT_DIR/extension/schemas/"
echo "Compiled GSettings schema"

if gnome-extensions enable "$UUID" 2>/dev/null; then
    echo "Enabled $UUID"
else
    echo "Could not enable $UUID yet."
    echo "On Wayland, GNOME Shell only picks up a brand-new extension directory after a full logout/login (it cannot reload in place like on X11)."
    echo "Log out and back in once, then re-run: gnome-extensions enable $UUID"
fi

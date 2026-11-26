#!/usr/bin/env bash
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APPS="$HOME/.local/share/applications"
FILE="$APPS/trustlinktn-control.desktop"
mkdir -p "$APPS"
cat >"$FILE" <<DESKTOP
[Desktop Entry]
Type=Application
Name=TrustLinkTN Panneau
Comment=Démarrer, arrêter et surveiller TrustLinkTN
Exec=$HERE/start.sh
Icon=$HERE/static/icon.svg
Terminal=false
Categories=Development;
StartupWMClass=TrustLinkTNPanel
DESKTOP
chmod +x "$FILE" "$HERE/start.sh"
DESK="$(xdg-user-dir DESKTOP 2>/dev/null || echo "$HOME/Desktop")"
if [ -d "$DESK" ]; then
  cp "$FILE" "$DESK/"
  chmod +x "$DESK/trustlinktn-control.desktop"
  gio set "$DESK/trustlinktn-control.desktop" metadata::trusted true 2>/dev/null || true
fi
update-desktop-database "$APPS" 2>/dev/null || true
echo "Icon installed: $FILE"
[ -d "$DESK" ] && echo "Also on the desktop: $DESK/trustlinktn-control.desktop"
echo "Search 'TrustLinkTN' in the Activities overview, or double-click the desktop icon."

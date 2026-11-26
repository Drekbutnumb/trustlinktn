#!/usr/bin/env bash
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
URL="http://127.0.0.1:9000"
VAR="$HERE/var"
PY="$(command -v python3.12 || command -v python3)"
mkdir -p "$VAR"

answers() { (exec 3<>/dev/tcp/127.0.0.1/9000) 2>/dev/null; }

case "${1:-open}" in
  stop)
    if [ -f "$VAR/panel.pid" ] && kill "$(cat "$VAR/panel.pid")" 2>/dev/null; then
      for _ in $(seq 1 50); do answers || break; sleep 0.2; done
      echo "Panel stopped (the pieces it started keep running)."
    else
      echo "The panel was not running."
    fi
    exit 0
    ;;
  open | start) ;;
  *)
    echo "usage: tools/control/start.sh [open|stop]" >&2
    exit 2
    ;;
esac

if ! answers; then
  setsid nohup "$PY" "$HERE/control.py" >>"$VAR/panel.out" 2>&1 </dev/null &
  for _ in $(seq 1 50); do answers && break; sleep 0.2; done
fi

if ! answers; then
  echo "The panel did not start: see $VAR/panel.out" >&2
  command -v notify-send >/dev/null && notify-send "TrustLinkTN" "Le panneau n'a pas démarré : voir tools/control/var/panel.out"
  exit 1
fi

if command -v google-chrome >/dev/null; then
  setsid google-chrome --app="$URL" --class=TrustLinkTNPanel >/dev/null 2>&1 </dev/null &
else
  xdg-open "$URL" >/dev/null 2>&1 &
fi
echo "Panel: $URL"

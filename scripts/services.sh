#!/usr/bin/env bash
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SELF="$ROOT/scripts/services.sh"
IDLE_MINUTES="${TRUSTLINK_IDLE_MINUTES:-30}"
PORTS="5432 6379 8333 23646"
cd "$ROOT"

watcher_pids() { pgrep -f "bash $SELF watch" || true; }

in_use() {
  local filter="" p
  for p in $PORTS; do filter="$filter${filter:+ or }sport = :$p or dport = :$p"; done
  [ -n "$(ss -Htn state established "( $filter )" 2>/dev/null)" ]
}

case "${1:-status}" in
  start)
    docker compose up -d
    for _ in $(seq 1 30); do
      healthy=$(docker compose ps --format '{{.Health}}' | grep -c '^healthy$')
      [ "$healthy" -ge 3 ] && break
      sleep 2
    done
    if [ -z "$(watcher_pids)" ]; then
      setsid nohup bash "$SELF" watch >/dev/null 2>&1 < /dev/null &
    fi
    docker compose ps --format '{{.Service}}: {{.Status}}'
    echo "They stop by themselves after $IDLE_MINUTES min without connections."
    ;;
  stop)
    docker compose stop
    for pid in $(watcher_pids); do kill "$pid" 2>/dev/null; done
    echo "Services stopped."
    ;;
  status)
    docker compose ps --format '{{.Service}}: {{.Status}}'
    if [ -n "$(watcher_pids)" ]; then echo "Idle watcher: running"; else echo "Idle watcher: not running"; fi
    ;;
  watch)
    idle=0
    while sleep 60; do
      [ -n "$(docker compose ps -q 2>/dev/null)" ] || exit 0
      if in_use; then idle=0; else idle=$((idle + 1)); fi
      if [ "$idle" -ge "$IDLE_MINUTES" ]; then
        docker compose stop >/dev/null 2>&1
        exit 0
      fi
    done
    ;;
  *)
    echo "usage: scripts/services.sh start|stop|status" >&2
    exit 2
    ;;
esac

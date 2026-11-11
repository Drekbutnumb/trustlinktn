#!/usr/bin/env bash
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DUMP="$ROOT/data/demo-snapshot.dump"
LOGS="$ROOT/data/logs"
MOBILE_ENV="$ROOT/mobile/.env.local"

read_env() {
  local file="$1" name="$2" default="${3:-}" value=""
  [ -f "$file" ] && value=$(grep -m1 -E "^\s*$name\s*=" "$file" | cut -d= -f2- | sed -e 's/^\s*//' -e 's/\s*$//' -e "s/^[\"']//" -e "s/[\"']$//")
  echo "${value:-$default}"
}

host_of() { echo "$1" | sed -E 's#^[a-zA-Z][a-zA-Z0-9+.-]*://(\[[^]]+\]|[^/:?#]+).*#\1#'; }

DB=$(read_env "$ROOT/.env" POSTGRES_DB trustlink)
DB_USER=$(read_env "$ROOT/.env" POSTGRES_USER trustlink)
REDIS_DB=$(read_env "$ROOT/.env" REDIS_DB 0)

phone_ip() {
  local configured
  configured=$(host_of "$(read_env "$MOBILE_ENV" EXPO_PUBLIC_API_ORIGIN)")
  if [ -n "$configured" ] && hostname -I | tr ' ' '\n' | grep -qx "$configured"; then
    echo "$configured"
    return
  fi
  ip -4 route get 1.1.1.1 2>/dev/null | sed -nE 's/.* src ([0-9.]+).*/\1/p'
}

run_window() {
  local title="$1" dir="$2" command="$3"
  mkdir -p "$LOGS"
  if command -v gnome-terminal >/dev/null && [ -n "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ]; then
    gnome-terminal --title="$title" --working-directory="$dir" -- bash -c "$command; exec bash"
  else
    local log="$LOGS/$(echo "$title" | tr -c 'a-zA-Z0-9' '-' | tr -s '-').log"
    (cd "$dir" && nohup bash -c "$command" >"$log" 2>&1 &)
    echo "$title: log in $log"
  fi
}

website_command() {
  cat <<EOF
pnpm build || { echo; echo 'The build failed. Starting the last build.'; grep -q '127.0.0.1:8001' .next/routes-manifest.json 2>/dev/null && echo 'WARNING: the last build talks to the e2e API (:8001), not the demo API (:8000): fix the build error and run scripts/demo.sh start again.'; echo; }
pnpm start
EOF
}

check() {
  if [ "$1" = ok ]; then printf '  [ok]  %s\n' "$2"; else printf '  [fix] %s\n        %s\n' "$2" "$3"; fi
}

phone_check() {
  local ip
  ip=$(phone_ip)
  echo
  if [ -z "$ip" ]; then
    echo "Phone: this laptop has no network address, a phone can't reach it. Turn on Wi-Fi or a hotspot."
    return
  fi
  local api="http://$ip:8000" web="http://$ip:3000" storage="http://$ip:8333"
  echo "Phone (Expo Go or the jury APK): this laptop is $ip on the network"
  echo "  API $api   website $web   storage $storage"
  for pair in "EXPO_PUBLIC_API_ORIGIN $api" "EXPO_PUBLIC_WEB_ORIGIN $web"; do
    set -- $pair
    local have
    have=$(read_env "$MOBILE_ENV" "$1")
    if [ -z "$have" ]; then
      check ok "mobile/.env.local: $1 not set (the app takes $2 from the QR code)"
    elif [ "$(host_of "$have")" = "$ip" ]; then
      check ok "mobile/.env.local: $1=$have"
    else
      check fix "mobile/.env.local: $1=$have" "set $1=$2 (or remove the line), then restart Expo"
    fi
  done
  local s3 base
  s3=$(read_env "$ROOT/.env" S3_PUBLIC_ENDPOINT_URL)
  if [ "$(host_of "$s3")" = "$ip" ]; then check ok ".env: S3_PUBLIC_ENDPOINT_URL=$s3"
  else check fix ".env: S3_PUBLIC_ENDPOINT_URL=${s3:-(empty)}" "set S3_PUBLIC_ENDPOINT_URL=$storage in .env, then restart the API and worker"; fi
  base=$(read_env "$ROOT/.env" PUBLIC_BASE_URL http://127.0.0.1:3000)
  if [ "$(host_of "$base")" = "$ip" ]; then check ok ".env: PUBLIC_BASE_URL=$base"
  else check fix ".env: PUBLIC_BASE_URL=$base" "set PUBLIC_BASE_URL=$web in .env, then restart the API and worker"; fi
  if timeout 2 bash -c "</dev/tcp/$ip/8333" 2>/dev/null; then check ok "storage answers on $ip:8333"
  else check fix "storage does not answer on $ip:8333" "docker-compose.yml binds 8333 to 127.0.0.1 only: a phone needs it on $ip"; fi
  if command -v ufw >/dev/null && systemctl is-active --quiet ufw; then
    echo "  [?]   ufw is on: allow 8000, 3000, 8081 and 8333 (sudo ufw allow 8000,3000,8081,8333/tcp)"
  fi
}

case "${1:-start}" in
  start)
    "$ROOT/scripts/services.sh" start
    ip=$(phone_ip)
    run_window "TrustLinkTN API :8000" "$ROOT/backend" "uv run uvicorn app.main:app --host 0.0.0.0 --port 8000 --timeout-keep-alive 75"
    run_window "TrustLinkTN worker" "$ROOT/backend" "uv run arq app.workers.main.WorkerSettings"
    run_window "TrustLinkTN website :3000" "$ROOT/frontend" "$(website_command)"
    expo="pnpm start"
    [ -n "$ip" ] && expo="REACT_NATIVE_PACKAGER_HOSTNAME=$ip pnpm start"
    run_window "TrustLinkTN phone app (Expo)" "$ROOT/mobile" "$expo"
    echo
    echo "Website: http://127.0.0.1:3000 (ready after its build, about 3 minutes)"
    phone_check
    echo
    echo "Put the demo data back between rehearsals: scripts/demo.sh restore"
    ;;
  phone-check)
    phone_check
    ;;
  snapshot)
    mkdir -p "$(dirname "$DUMP")"
    cd "$ROOT"
    docker compose exec -T postgres pg_dump -U "$DB_USER" -Fc "$DB" >"$DUMP"
    size=$(stat -c %s "$DUMP")
    if [ "$size" -lt 1024 ]; then echo "The snapshot looks empty: are the services up (scripts/services.sh start)?" >&2; exit 1; fi
    echo "Saved the demo database to $DUMP ($((size / 1048576)) MB)."
    ;;
  restore)
    if [ ! -f "$DUMP" ]; then echo "No snapshot yet: run scripts/demo.sh snapshot once after seeding." >&2; exit 1; fi
    hours=$(( ($(date +%s) - $(stat -c %Y "$DUMP")) / 3600 ))
    if [ "$hours" -ge 12 ]; then
      echo
      echo "WARNING: this snapshot is $hours hours old ($(date -r "$DUMP"))."
      echo "Its deadlines, 'last 24 h' scenes and 7-day steps are counted from that time."
      echo "On demo day, seed again instead (docs/demo-script.md 'Before the demo'), then scripts/demo.sh snapshot."
      echo
    fi
    cd "$ROOT"
    docker compose exec -T postgres pg_restore -U "$DB_USER" -d "$DB" --clean --if-exists --no-owner <"$DUMP"
    docker compose exec -T redis redis-cli -n "$REDIS_DB" FLUSHDB >/dev/null
    echo "The demo data is back to the saved state (Redis cleared: rate limits, codes, caches)."
    echo "Restart the API if it was running (its caches)."
    ;;
  *)
    echo "usage: scripts/demo.sh start|snapshot|restore|phone-check" >&2
    exit 2
    ;;
esac

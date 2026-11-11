#!/usr/bin/env bash
set -euo pipefail

LABEL="${1:-demo}"
USERS="${USERS:-100}"
SPAWN="${SPAWN:-10}"
TIME="${TIME:-5m}"
RUNS="${RUNS:-3}"
HOST="${HOST:-http://127.0.0.1:8000}"
TOOL_CPUS="${PERF_LOAD_CPUS:-17-19}"

cd "$(dirname "$0")/.."
OUT="perf/results/$(date +%Y%m%d-%H%M)-$LABEL"
mkdir -p "$OUT"

{
  echo "label=$LABEL users=$USERS spawn=$SPAWN time=$TIME runs=$RUNS"
  lscpu | grep -E "Model name|^CPU\(s\)|max MHz"
  free -h | head -2
  uname -srm
  docker compose -f docker-compose.yml -f perf/docker-compose.perf.yml ps --format "{{.Name}} {{.Status}}"
} > "$OUT/machine.txt"

curl -fsS "$HOST/health/live" > /dev/null

for i in $(seq 1 "$RUNS"); do
  taskset -c "$TOOL_CPUS" uvx --from locust==2.31.8 locust -f perf/locustfile.py --headless \
    -u "$USERS" -r "$SPAWN" -t "$TIME" --host "$HOST" \
    --csv "$OUT/run$i" --html "$OUT/run$i.html" --only-summary --exit-code-on-error 0
  sleep 30
done

python3 perf/summary.py "$OUT"

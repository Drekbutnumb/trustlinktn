# Performance runs (KPI numbers and screenshots)

The kit in `perf/` measures the real stack under load on a Linux machine: the whole app in Docker (profile
`full`), a Locust load test on the routes that work, and Prometheus + Grafana for live graphs. Nothing is mocked:
the numbers are what the machine measured. The report states the machine and the settings next to every number.

## What is in `perf/`

| File | What it does |
|---|---|
| `docker-compose.perf.yml` | Override for the laptop: Postgres sized for 16 GB (1 GB buffers, 200 connections), 12 API workers (one per fast-core thread), no memory limits, app containers pinned to the fast cores (`PERF_APP_CPUS`, default `0-11`), monitoring pinned to the others (`PERF_TOOL_CPUS`, default `12-19`), profile `perf` for cAdvisor, node-exporter, postgres-exporter, Prometheus, Grafana |
| `locustfile.py` | Visitors (Marché list, search, product, public disputes list and page, store page, carrier lookup) and signed-in buyers (`/dev/login-as`, counters, basket, Marché), 3 visitors for 1 buyer |
| `run.sh` | `RUNS` headless runs (default 3 × 5 min, 100 users), saves CSV + HTML per run, the machine details and `summary.md` (median of the runs per route: median, p95, p99, req/s, errors) |
| `summary.py` | Builds `summary.md` from the runs |
| `prepare.sh` | Shows the CPUs (which ones are the fast cores), memory, disks, the CPU governor |
| `prometheus.yml`, `grafana/` | Scrape config and the ready dashboard "TrustLinkTN load test" |

Results go to `perf/results/<date>-<label>/` (not committed).

## Downloads on the laptop (ask before, see the memory rule)

- Docker images, pulled by compose: `ghcr.io/google/cadvisor:v0.60.6`, `prom/node-exporter:v1.8.1`,
  `prometheuscommunity/postgres-exporter:v0.15.0`, `prom/prometheus:v2.53.0`, `grafana/grafana:11.1.0` (about 700 MB
  together), plus the app images built from `backend/` and `frontend/` (the backend image with Chromium, about 1.5 GB).
- Locust, through `uvx --from locust==2.31.8` (about 60 MB, cached).
- `cpupower` (package `linux-tools-common` / `linux-tools-$(uname -r)` on Ubuntu) if the governor command is missing.

## Steps on the laptop

1. Plugged in, power mode "performance", browser and heavy apps closed.
2. `git clone` the repo, copy `.env` (same as the PC; `APP_ENV=dev`, `DEMO_TOOLS=true` so `/dev/login-as` works).
3. `bash perf/prepare.sh`: note which CPU numbers are the fast cores; if they are not `0-11`, export
   `PERF_APP_CPUS` and `PERF_TOOL_CPUS` accordingly. Run the two `sudo` lines it prints.
4. Start everything:
   `docker compose -f docker-compose.yml -f perf/docker-compose.perf.yml --profile full --profile perf up -d --build`
5. Seed the demo world: `cd backend && uv sync && uv run python -m app.demo.seed` (as in README, against
   127.0.0.1).
6. Test at demo size: `bash perf/run.sh demo`.
7. Optional, 50 times the demo: `uv run python -m app.demo.scale --factor 50` (its own database
   `trustlink_scale`), then restart the API on it:
   `PERF_DB=trustlink_scale docker compose -f docker-compose.yml -f perf/docker-compose.perf.yml --profile full --profile perf up -d`
   and `bash perf/run.sh scale50`. Product photos of the copied world point to the scale bucket, so images may be
   missing; the API numbers are still real.
8. Screenshots while a run is going: Grafana http://127.0.0.1:3001 (dashboard "TrustLinkTN load test"), and the
   Locust HTML report of each run (`runN.html`: charts of response times, users, requests/s).

## Cache off, then on (before / after)

`app/core/response_cache.py` keeps the GET answers of the busy read routes (Marché list, search and recent,
public disputes and public store pages, the carrier list, `/me/counters`, `/me/basket`) in Redis for
`RESPONSE_CACHE_SECONDS`. The key holds the path, the query, the `Authorization` header and the language, so each
signed-in token has its own entry; evidence files, non-GET requests and answers other than 200 are never kept.
A hit carries the header `x-cache: hit`. Off by default (0).

1. `bash perf/run.sh nocache` (the override passes `PERF_CACHE`, default 0).
2. `PERF_CACHE=20 docker compose -f docker-compose.yml -f perf/docker-compose.perf.yml --profile full --profile perf up -d`
   then `bash perf/run.sh cache20`.
3. The report states "with a 20-second response cache" next to the cached numbers.

Migration 0067 indexes 39 foreign keys that are read often and had no index (found with a catalogue query:
foreign keys whose column starts no index), declared for the models in `app/models/hot_indexes.py`.

## Reading the numbers

- Use the medians of `summary.md` for the report table, with `machine.txt` (CPU, RAM, kernel) and the settings
  (users, duration, workers, CPU pinning).
- Errors: a `429` is the rate limit doing its job, not a failure of the server; say so if any appear.
- Compare `demo` and `scale50` per route: that is the "p95 at demo size vs 50×" chart proposed in
  `docs/improvements.md`.

## Backend test speed (integration lanes)

Same lanes as README "Checks", inside a memory cap (free RAM minus 700 MB, up to 4 GB of zram swap):
```bash
cd backend
CAP=$(( $(awk '/MemAvailable/{print int($2/1024)}' /proc/meminfo) - 700 ))M
RUN="systemd-run --user --scope -p MemoryMax=$CAP -p MemorySwapMax=4G"
$RUN uv run pytest -m "integration and not ml and not browser and not video and not budget" -n 10
$RUN uv run pytest -m "integration and ml" -n 2
$RUN uv run pytest -m "integration and (browser or video or budget)" -n 2
```
- First full fast-lane run with `-n 10`; try `-n 12` later if RAM stays fine (at most 14: one Redis db per worker).
- The fast lane uses fake AI models (`tests/fake_models.py`) and one thread per worker (`tests/conftest.py`): about
  400 MB per worker instead of 1.0-1.6 GB. A test that fails only because of the fakes gets `@pytest.mark.ml`.
- Measured on a 4-file sample (25 tests, `-n 4`): 35.6 s before, 12.2 s after, CPU time 529 s to about 36 s.
- TODO: per-test `TRUNCATE` (about 70 tables) -> `SAVEPOINT` rollback; check the setup time with `--durations`
  after the first full run.
- RapidOCR on onnxruntime (until 2026-11-15): `MODEL_THREADS=6` measured about 2x faster than the default (202 vs
  447 ms per image, 10 images); don't pin it to the P-cores (305 ms per image when pinned).
- RapidOCR since 2026-11-15: `rapidocr` 3.10 with its OpenVINO engine on CPU, same PP-OCRv4 model files, same text as
  before on 20 of 20 sample images (lines, order and count). 686 -> 304 ms per image (about 2.3x). Threads don't matter
  here (default 304 ms, `MODEL_THREADS=6` 304 ms), so `MODEL_THREADS` still applies to OCR (1 in the tests). The Iris Xe
  GPU was slower (142 vs 101 ms per image, 3 images) and lost text: not used. If OpenVINO can't load, the backend logs a
  warning and reads with onnxruntime (same models, same words).

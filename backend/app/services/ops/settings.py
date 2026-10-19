from typing import Any

DEFAULTS: dict[str, Any] = {
    "ops_worker_silent_after_seconds": 30,
    "ops_metrics_window_minutes": 60,
    "ops_metrics_top_routes": 15,
    "ops_client_errors_per_ip_per_hour": 30,
    "ops_client_errors_keep_days": 14,
    "ops_client_errors_shown": 10,
}

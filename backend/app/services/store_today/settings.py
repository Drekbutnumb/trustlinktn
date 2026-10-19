from typing import Any

DEFAULTS: dict[str, Any] = {
    "store_low_stock_days": 3,
    "store_low_stock_sales_days": 14,
    "store_today_tasks_per_kind": 30,
    "store_search_results": 5,
    "store_search_min_chars": 2,
    "store_weekly_summary_hour": 9,
    "store_task_snooze_kinds": ["question", "review_to_answer", "low_stock"],
    "store_task_snooze_hour": 8,
    "store_night_reply_from_hour": 22,
    "store_night_reply_until_hour": 8,
    "store_night_reply_text": "Réponse automatique : nous répondons demain matin.",
    "store_holiday_max_days": 60,
}

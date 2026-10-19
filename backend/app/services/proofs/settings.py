from typing import Any

DEFAULTS: dict[str, Any] = {
    "proof_kinds": [
        "chat_screenshot",
        "payment_receipt",
        "purchase_receipt",
        "listing_screenshot",
        "delivery_slip",
        "parcel_label",
        "tracking_screenshot",
        "item_photo",
        "call_log",
        "unboxing_video",
        "packing_video",
        "other",
    ],
    "proof_files_per_purchase": 12,
    "proof_label_max_chars": 120,
    "proof_note_max_chars": 1000,
    "proof_recording_kinds": {
        "unboxing": {"kind": "unboxing_video", "side": "buyer"},
        "packing": {"kind": "packing_video", "side": "store"},
    },
    "proof_packing_order_states": ["confirmed", "shipped"],
    "proof_video_max_seconds": 120,
    "proof_recording_grace_seconds": 20,
    "proof_session_ttl_seconds": 900,
    "proof_recordings_per_day": 20,
    "proof_recording_mimes": ["video/webm", "video/mp4"],
}

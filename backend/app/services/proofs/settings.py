"""Proof locker and recorder: tunables (merged into app.services.settings.DEFAULTS; admins
override with a row)."""

from typing import Any

DEFAULTS: dict[str, Any] = {
    # The evidence kinds a file of the locker may be (GET /proofs/reference `kinds`): the order
    # confirmation in a chat, the payment receipt, the listing, the parcel, the videos.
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
    # Files one purchase keeps (the live ones; a file taken out of the locker no longer counts).
    "proof_files_per_purchase": 12,
    # The words of a purchase outside the platform ("Robe noire, taille M") and its private note.
    "proof_label_max_chars": 120,
    "proof_note_max_chars": 1000,
    # The recorder: each kind of recording, the evidence kind it is kept as and who films it
    # (buyer: her parcel, any order of hers or a purchase of her locker; store: an order of its
    # verified store, packed in the states below). Then the longest recording (the browser stops
    # by itself) and the seconds of slack between the server's start and the camera's (camera
    # start, the stop button, the network).
    "proof_recording_kinds": {
        "unboxing": {"kind": "unboxing_video", "side": "buyer"},
        "packing": {"kind": "packing_video", "side": "store"},
    },
    # The states of an order a store films its packing in (as the photo before shipping).
    "proof_packing_order_states": ["confirmed", "shipped"],
    "proof_video_max_seconds": 120,
    "proof_recording_grace_seconds": 20,
    # An opened session must be finished (filmed and uploaded) within this many seconds.
    "proof_session_ttl_seconds": 900,
    # Sessions one account may open per day (429 after).
    "proof_recordings_per_day": 20,
    # The containers the recorder may send (MediaRecorder: WebM in Chrome / Firefox, MP4 in
    # Safari and the phone app).
    "proof_recording_mimes": ["video/webm", "video/mp4"],
}

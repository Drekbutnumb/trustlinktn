"""Outbox job types of the community module: job_type -> (worker function, payload -> kwargs).
Merged into app.services.outbox.HANDLERS. Keep this file import-free (no cycles).

Jobs the community core WRITES (same transaction as the content); their handlers live
in the AI module (app/services/ai/events.py), so this dict stays empty:
- community.post_created   {"post_id"}     posts.PostService.create
- community.post_edited    {"post_id"}     posts.PostService.edit (title/body/price changed)
- community.comment_created {"comment_id"} comments.CommentService.create
- community.comment_edited {"comment_id"}  comments.CommentService.edit
- community.media_ready    {"media_id"}    media.MediaService.index_store_photos (store-post
  photos, after the image index + media.facts)
"""

from collections.abc import Callable
from typing import Any

OUTBOX: dict[str, tuple[str, Callable[[dict], dict[str, Any]]]] = {}

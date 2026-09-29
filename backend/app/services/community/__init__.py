"""Communities module (Reddit-style posts, nested comments, media, reactions, feed).

Self-contained: its settings (settings.py), background jobs (jobs.py), outbox events
(events.py) and API router (app/api/v1/community.py) are plugged into the core in one
place each (settings.DEFAULTS, workers.main, outbox.HANDLERS, app.main). Turn it off with
COMMUNITY_ENABLED=false.
"""

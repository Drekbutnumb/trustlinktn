"""Worker functions and cron jobs of the community module (added to WorkerSettings)."""

from arq import cron


async def cleanup_community_media(ctx: dict) -> int:
    """Daily: pictures never uploaded, refused, or never attached to a post or comment
    are deleted (storage objects + rows). Thresholds: community_media_* settings."""
    from app.services.community.media import cleanup_orphans

    async with ctx["session_factory"]() as session:
        n = await cleanup_orphans(session, ctx["s3"], ctx["bucket"])
        await session.commit()
        return n


FUNCTIONS: list = []
CRONS: list = [cron(cleanup_community_media, hour={4}, minute={20}, run_at_startup=False)]

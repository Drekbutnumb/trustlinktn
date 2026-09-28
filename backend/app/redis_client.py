from redis.asyncio import Redis

from app.core.config import get_settings


def create_redis(db: int | None = None) -> Redis:
    settings = get_settings()
    return Redis(
        host=settings.redis_host,
        port=settings.redis_port,
        password=settings.redis_password.get_secret_value(),
        db=settings.redis_db if db is None else db,
        decode_responses=True,
    )

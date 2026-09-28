import os

from app.core.config import ROOT_ENV_FILE

# Unit tests must run without a .env (e.g. CI). Values are placeholders; nothing connects.
if not ROOT_ENV_FILE.exists():
    for key in (
        "POSTGRES_USER",
        "POSTGRES_PASSWORD",
        "POSTGRES_DB",
        "REDIS_PASSWORD",
        "S3_ACCESS_KEY",
        "S3_SECRET_KEY",
    ):
        os.environ.setdefault(key, "test")

import base64
import os

from app.core.config import ROOT_ENV_FILE

# Unit tests must run without a .env (e.g. CI). Values are placeholders; nothing connects.
if not ROOT_ENV_FILE.exists():
    _key = base64.b64encode(b"k" * 32).decode()
    for key, value in {
        "POSTGRES_USER": "test",
        "POSTGRES_PASSWORD": "test",
        "POSTGRES_DB": "test",
        "REDIS_PASSWORD": "test",
        "S3_ACCESS_KEY": "test",
        "S3_SECRET_KEY": "test",
        "IDENTIFIER_HMAC_KEY": _key,
        "ENCRYPTION_KEYS": f"1:{_key}",
        "JWT_SECRET": "test-jwt-secret-test-jwt-secret-000",
    }.items():
        os.environ.setdefault(key, value)

import os

for _name in (
    "OMP_NUM_THREADS",
    "OPENBLAS_NUM_THREADS",
    "MKL_NUM_THREADS",
    "NUMEXPR_NUM_THREADS",
    "MODEL_THREADS",
):
    os.environ.setdefault(_name, "1")

import base64  # noqa: E402

import cv2  # noqa: E402

from app.core.config import ROOT_ENV_FILE  # noqa: E402

cv2.setNumThreads(1)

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

from functools import lru_cache
from pathlib import Path

from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy import URL

# 127.0.0.1, not localhost: on Windows "localhost" tries IPv6 first and stalls ~2s.
# Repo-root .env when running with uv on the host; in Docker, env comes from compose.
ROOT_ENV_FILE = Path(__file__).resolve().parents[3] / ".env"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=ROOT_ENV_FILE, extra="ignore")

    app_env: str = "dev"

    postgres_host: str = "127.0.0.1"
    postgres_port: int = 5432
    postgres_user: str
    postgres_password: SecretStr
    postgres_db: str

    redis_host: str = "127.0.0.1"
    redis_port: int = 6379
    redis_password: SecretStr

    s3_endpoint_url: str = "http://127.0.0.1:8333"
    s3_access_key: str
    s3_secret_key: SecretStr
    s3_region: str = "us-east-1"
    s3_bucket_evidence: str = "evidence"
    # Host browsers/apps use for presigned uploads (the backend container sees "storage").
    s3_public_endpoint_url: str | None = None

    health_check_timeout_seconds: float = 2.0

    # Identifier protection. Keys are base64-encoded 32 bytes.
    # HMAC: lets us find a value without storing it in clear. Version is stored per row
    # so the key can be rotated by re-hashing.
    identifier_hmac_key: SecretStr
    identifier_hmac_key_version: int = 1
    # AES-256-GCM keys as "id:base64,id:base64". Old keys stay listed to decrypt old rows.
    encryption_keys: SecretStr
    encryption_active_key_id: int = 1

    # Internal/dev endpoints (/api/v1/internal). Empty = disabled.
    internal_api_key: SecretStr = SecretStr("")

    redis_db: int = 0

    # Web app origins allowed to call the API from a browser (comma-separated).
    # PUBLIC_BASE_URL is always allowed too (e.g. the laptop's LAN IP for phones).
    # the website, and the phone app's browser preview (mobile/, Expo on :8081); a phone needs none
    cors_origins: str = (
        "http://127.0.0.1:3000,http://localhost:3000,http://localhost:8081,http://127.0.0.1:8081"
    )

    # Demo tools (/api/v1/dev: persona switcher, message inbox, deadline shortcut).
    # Only ever active when APP_ENV=dev.
    demo_tools: bool = True

    # Auth
    jwt_secret: SecretStr
    # Short in production; ~120 for a live demo (a token must outlive a scenario).
    access_token_ttl_minutes: int = 15
    refresh_token_ttl_days: int = 30
    sms_provider: str = "console"
    # Where people open public pages (order confirmation, receipts, trust cards): the
    # web app. Used in links, WhatsApp messages and QR codes.
    public_base_url: str = "http://127.0.0.1:3000"
    # WhatsApp Cloud API (Meta). Empty token = WhatsApp off (SMS only).
    whatsapp_token: SecretStr = SecretStr("")
    whatsapp_phone_number_id: str = ""
    whatsapp_api_version: str = "v23.0"
    whatsapp_template_claim: str = "claim_published"
    # Neutral notifications (ACC-4): one text variable, approved in fr / ar / en.
    whatsapp_template_notice: str = "notification"
    # SMS_PROVIDER=whatsapp: the approved authentication template of the sign-in / sign-up codes
    whatsapp_template_code: str = "code"
    # SMS_PROVIDER=android_gateway: an Android phone's SMS gateway app on the same network
    sms_gateway_url: str = ""
    sms_gateway_user: str = ""
    sms_gateway_password: SecretStr = SecretStr("")
    whatsapp_template_lang: str = "fr"
    # Push notifications of the phone app (Expo Push API). Optional: only needed when the Expo
    # project turns on "enhanced push security"; empty = requests go without a token.
    expo_access_token: SecretStr = SecretStr("")
    otp_ttl_seconds: int = 300
    otp_max_attempts: int = 5
    # Email (confirmation links). "console": dev only (server log + demo inbox);
    # "smtp": any SMTP server (port 465 = TLS, otherwise STARTTLS when enabled).
    email_provider: str = "console"
    email_from: str = "TrustLinkTN <no-reply@trustlinktn.test>"
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: SecretStr = SecretStr("")
    smtp_starttls: bool = True

    # Evidence processing
    # OCR: rapid (RapidOCR, CPU) | paddle (PaddleOCR, reads Arabic script; optional install
    # `uv sync --extra ocr-paddle`, missing -> RapidOCR with a warning) | none. services/ocr.py
    ocr_engine: str = "rapid"
    # PaddleOCR models, downloaded once on first use from PaddlePaddle's model host into
    # ~/.paddlex/official_models (PADDLE_PDX_CACHE_HOME moves it). The Arabic recognizer
    # also reads Latin letters (French accents) and digits.
    ocr_paddle_det_model: str = "PP-OCRv5_mobile_det"
    ocr_paddle_rec_model: str = "arabic_PP-OCRv5_mobile_rec"
    ocr_paddle_det_max_side: int = 2000  # detection on a copy at most this big (like RapidOCR)
    ocr_paddle_mkldnn: bool = True  # oneDNN CPU speed-up (paddlepaddle 3.3 breaks it on Windows)
    # Image similarity (CLIP via ONNX, runs in the worker). Model downloads once (~340 MB).
    image_embedding_model: str = "Qdrant/clip-ViT-B-32-vision"
    image_embeddings_enabled: bool = True
    # Optional automatic web search for public store photos (SerpApi free quota).
    serpapi_key: SecretStr = SecretStr("")
    face_detection: bool = True
    # ffprobe (FFmpeg) for a video's own metadata: date, device, rotation, GPS presence. Empty: the
    # one on PATH, if any (without it the videos keep OpenCV's facts only).
    ffprobe_path: str = ""

    # Modules
    community_enabled: bool = True
    ai_enabled: bool = True
    # Free external AI providers (empty = that provider is skipped). Tried in order;
    # without any key the AI module runs on internal models + rules only.
    gemini_api_key: SecretStr = SecretStr("")
    groq_api_key: SecretStr = SecretStr("")
    openrouter_api_key: SecretStr = SecretStr("")
    # Model per provider (free tiers, checked 2026-09). "gemini-flash-latest" follows
    # Google's current Flash model; "openrouter/free" routes to an available free model.
    gemini_model: str = "gemini-flash-latest"
    groq_model: str = "llama-3.3-70b-versatile"
    openrouter_model: str = "openrouter/free"

    @property
    def is_prod(self) -> bool:
        return self.app_env == "prod"

    @property
    def demo_tools_enabled(self) -> bool:
        return self.app_env == "dev" and self.demo_tools

    @property
    def cors_origin_list(self) -> list[str]:
        origins = [o.strip().rstrip("/") for o in self.cors_origins.split(",") if o.strip()]
        base = self.public_base_url.rstrip("/")
        return origins if base in origins else [*origins, base]

    @property
    def database_url(self) -> URL:
        return URL.create(
            drivername="postgresql+asyncpg",
            username=self.postgres_user,
            password=self.postgres_password.get_secret_value(),
            host=self.postgres_host,
            port=self.postgres_port,
            database=self.postgres_db,
        )


@lru_cache
def get_settings() -> Settings:
    return Settings()

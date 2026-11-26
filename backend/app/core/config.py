from functools import lru_cache
from pathlib import Path

from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy import URL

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
    s3_public_endpoint_url: str | None = None

    health_check_timeout_seconds: float = 2.0

    identifier_hmac_key: SecretStr
    identifier_hmac_key_version: int = 1
    encryption_keys: SecretStr
    encryption_active_key_id: int = 1

    internal_api_key: SecretStr = SecretStr("")

    redis_db: int = 0

    cors_origins: str = (
        "http://127.0.0.1:3000,http://localhost:3000,http://localhost:8081,http://127.0.0.1:8081"
    )

    demo_tools: bool = True
    request_log: bool = True
    response_cache_seconds: int = 0
    prod_max_access_token_ttl_minutes: int = 15
    prod_local_origin_words: str = "127.0.0.1,localhost,0.0.0.0,[::1]"

    jwt_secret: SecretStr
    access_token_ttl_minutes: int = 15
    refresh_token_ttl_days: int = 30
    staff_refresh_token_ttl_hours: int = 12
    sms_provider: str = "console"
    public_base_url: str = "http://127.0.0.1:3000"
    whatsapp_token: SecretStr = SecretStr("")
    whatsapp_phone_number_id: str = ""
    whatsapp_api_version: str = "v23.0"
    whatsapp_template_claim: str = "claim_published"
    whatsapp_template_notice: str = "notification"
    whatsapp_template_code: str = "code"
    sms_gateway_url: str = ""
    sms_gateway_user: str = ""
    sms_gateway_password: SecretStr = SecretStr("")
    textbelt_url: str = "https://textbelt.com/text"
    textbelt_key: SecretStr = SecretStr("textbelt")
    gatewayapi_url: str = "https://messaging.gatewayapi.com/mobile/single"
    gatewayapi_token: SecretStr = SecretStr("")
    gatewayapi_sender: str = "TrustLinkTN"
    whatsapp_template_lang: str = "fr"
    expo_access_token: SecretStr = SecretStr("")
    otp_ttl_seconds: int = 300
    otp_max_attempts: int = 5
    email_provider: str = "console"
    email_from: str = "TrustLinkTN <no-reply@trustlinktn.test>"
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: SecretStr = SecretStr("")
    smtp_starttls: bool = True

    ocr_engine: str = "rapid"
    ocr_paddle_det_model: str = "PP-OCRv5_mobile_det"
    ocr_paddle_rec_model: str = "arabic_PP-OCRv5_mobile_rec"
    ocr_paddle_det_max_side: int = 2000
    ocr_paddle_mkldnn: bool = True
    image_embedding_model: str = "Qdrant/clip-ViT-B-32-vision"
    model_threads: int = 0
    image_embeddings_enabled: bool = True
    serpapi_key: SecretStr = SecretStr("")
    face_detection: bool = True
    ffprobe_path: str = ""

    community_enabled: bool = True
    ai_enabled: bool = True
    gemini_api_key: SecretStr = SecretStr("")
    groq_api_key: SecretStr = SecretStr("")
    openrouter_api_key: SecretStr = SecretStr("")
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

    def production_problems(self) -> list[str]:
        if not self.is_prod:
            return []
        problems = []
        if self.demo_tools:
            problems.append("DEMO_TOOLS is on")
        if self.sms_provider == "console":
            problems.append("SMS_PROVIDER is console")
        if self.email_provider == "console":
            problems.append("EMAIL_PROVIDER is console")
        local = [w.strip() for w in self.prod_local_origin_words.split(",") if w.strip()]
        for origin in self.cors_origin_list:
            if origin == "*" or any(word in origin for word in local):
                problems.append(f"CORS allows {origin}")
        if self.access_token_ttl_minutes > self.prod_max_access_token_ttl_minutes:
            problems.append(
                f"ACCESS_TOKEN_TTL_MINUTES is {self.access_token_ttl_minutes} "
                f"(at most {self.prod_max_access_token_ttl_minutes})"
            )
        return problems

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

import secrets
from pathlib import Path
from typing import Literal

from dotenv import load_dotenv
from pydantic import Field, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

ENV_FILE = Path(__file__).resolve().parents[2] / ".env"
load_dotenv(dotenv_path=ENV_FILE, override=False)

_INSECURE_SECRET_MARKERS = (
    "change-this",
    "your-secret",
    "kharchaklick-super-secret",
    "changeme",
    "secret",
    "default",
)


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=ENV_FILE,
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # Environment
    ENVIRONMENT: Literal["development", "test", "production"] = "development"

    # Database
    DB_USER: str | None = None
    DB_PASSWORD: str | None = None
    DB_HOST: str | None = None
    DB_PORT: int = 5432
    DB_NAME: str | None = None

    # JWT Authentication
    JWT_SECRET_KEY: str | None = None
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = Field(default=60, ge=1, le=10080)

    # CORS
    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173"

    # AI / Ollama Foundation Configuration
    AI_ENABLED: bool = True
    OLLAMA_BASE_URL: str = "http://localhost:11434"
    OLLAMA_MODEL: str = "llama3.2"
    AI_TIMEOUT_SECONDS: float = Field(default=30.0, gt=0.0, le=120.0)
    AI_MAX_RETRIES: int = Field(default=2, ge=0, le=5)
    AI_RETRY_BACKOFF_SECONDS: float = Field(default=0.5, ge=0.0, le=10.0)
    AI_TEMPERATURE: float = Field(default=0.1, ge=0.0, le=1.0)

    @field_validator("ENVIRONMENT", mode="before")
    @classmethod
    def normalize_environment(cls, value: str) -> str:
        return str(value).strip().lower()

    @field_validator("OLLAMA_BASE_URL")
    @classmethod
    def validate_ollama_base_url(cls, value: str) -> str:
        cleaned = value.strip().rstrip("/")
        if not (cleaned.startswith("http://") or cleaned.startswith("https://")):
            raise ValueError("OLLAMA_BASE_URL must start with http:// or https://")
        return cleaned

    @field_validator("OLLAMA_MODEL")
    @classmethod
    def validate_ollama_model(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("OLLAMA_MODEL cannot be empty")
        return cleaned

    @model_validator(mode="after")
    def validate_jwt_secret(self) -> "Settings":
        secret = (self.JWT_SECRET_KEY or "").strip()
        lowered = secret.lower()
        is_placeholder = any(lowered.startswith(marker) or lowered == marker for marker in _INSECURE_SECRET_MARKERS)

        if self.ENVIRONMENT == "production":
            if not secret or len(secret) < 32 or is_placeholder:
                raise ValueError(
                    "JWT_SECRET_KEY must be explicitly configured with at least 32 characters "
                    "and must not use an insecure default value in production."
                )
        elif not secret:
            # Generate an ephemeral per-process secret in development/test if unset.
            self.JWT_SECRET_KEY = secrets.token_urlsafe(48)

        return self

    @property
    def cors_origins_list(self) -> list[str]:
        return [origin.strip() for origin in self.CORS_ORIGINS.split(",") if origin.strip()]


settings = Settings()

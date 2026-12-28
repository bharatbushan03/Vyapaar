from typing import Literal
from pathlib import Path

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

class Settings(BaseSettings):
    database_url: str = "sqlite:///./vyapaar.db"
    require_postgres: bool = False
    storefront_shop_ids: str = ""
    api_cors_origins: str = "http://localhost:3000,http://localhost:8081"
    dashboard_url: str = ""
    storefront_url: str = ""
    gemini_api_key: str = ""
    gemini_model: str = "gemini-2.5-flash"
    gnani_api_key: SecretStr = SecretStr("")
    elasticsearch_url: str = ""
    elasticsearch_api_key: SecretStr = SecretStr("")
    elasticsearch_index: str = Field(default="vyapaar-products-v1", pattern=r"^[a-z0-9][a-z0-9_-]{0,127}$")
    upload_dir: str = "./storage"
    r2_endpoint: str = ""
    r2_bucket: str = ""
    r2_access_key_id: str = ""
    r2_secret_access_key: SecretStr = SecretStr("")
    r2_public_url: str = ""
    max_upload_mb: int = Field(default=12, gt=0)
    cashfree_mode: Literal["sandbox", "production"] = "sandbox"
    cashfree_client_id: str = ""
    cashfree_client_secret: SecretStr = SecretStr("")
    cashfree_webhook_url: str = ""
    smtp_host: str = ""
    smtp_port: int = Field(default=587, gt=0, le=65535)
    smtp_username: str = ""
    smtp_password: SecretStr = SecretStr("")
    smtp_from_email: str = ""
    smtp_use_ssl: bool = False
    support_email_to: str = ""
    model_config = SettingsConfigDict(env_file=Path(__file__).resolve().parents[1] / ".env",
                                      env_file_encoding="utf-8", extra="ignore")

settings = Settings()

from typing import Literal

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

class Settings(BaseSettings):
    database_url: str = "sqlite:///./vyapaar.db"
    require_postgres: bool = False
    storefront_shop_ids: str = ""
    api_cors_origins: str = "http://localhost:3000,http://localhost:8081"
    dashboard_url: str = ""
    gemini_api_key: str = ""
    gemini_model: str = "gemini-2.5-flash"
    upload_dir: str = "./storage"
    max_upload_mb: int = Field(default=12, gt=0)
    cashfree_mode: Literal["sandbox", "production"] = "sandbox"
    cashfree_client_id: str = ""
    cashfree_client_secret: SecretStr = SecretStr("")
    cashfree_webhook_url: str = ""
    model_config = SettingsConfigDict(env_file=(".env", "../.env"), extra="ignore")

settings = Settings()

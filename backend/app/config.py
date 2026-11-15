from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")
    phoenix_logo_url: str = ""  # avatar for messages posted through Discord webhooks
    database_url: str
    discord_guild_id: int = 1516016433773936750
    discord_client_id: str
    discord_client_secret: str
    discord_redirect_uri: str
    session_secret: str
    frontend_origin: str = "http://localhost:5173"
    public_app_url: str = "http://localhost:5173"
    cookie_secure: bool = True
    steam_api_key: str = ""
    discord_token: str = ""
    gemini_api_key: str = ""
    gemini_model: str = "gemini-flash-lite-latest"
    staff_ai_monitor_discord_id: int = 1162838607220965377
    rate_limit_storage_uri: str = "memory://"
    member_login_log_channel_id: int = 1556189585946579076
    mutiny_staff_login_channel_id: int = 1559063076098285578
    mutiny_command_copy_channel_id: int = 1559063203810508931


@lru_cache
def settings() -> Settings:
    return Settings()

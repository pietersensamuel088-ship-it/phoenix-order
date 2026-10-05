import json
import os
from pathlib import Path
from urllib.parse import urlparse

DEFAULT_CONFIG = {"token": "", "api_base": "", "log_path": None, "paused": False, "base_url": None}
DEFAULT_STATE = {"path": None, "offset": 0, "size_seen": 0, "gmod_pid": None, "last_rules_version": None, "rules": None, "autostart_enabled_on_first_run": False}


def app_dir() -> Path:
    d = Path(os.environ.get("APPDATA") or Path.home()) / "PhoenixTray"
    d.mkdir(parents=True, exist_ok=True)
    return d


def _load(name: str, defaults: dict, d: Path | None) -> dict:
    try:
        data = json.loads(((d or app_dir()) / name).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        data = {}
    data = {**defaults, **(data if isinstance(data, dict) else {})}
    base = data.get("api_base") or ""
    u = urlparse(base)
    if name == "config.json" and base and not (u.scheme == "https" or (u.scheme == "http" and u.hostname in ("localhost", "127.0.0.1"))):
        raise ValueError(f"api_base must be https:// (or http://localhost for dev), got {base!r}; edit config.json")
    if name == "config.json" and data.get("base_url"):
        u = urlparse(data.get("base_url") or "")
        if u.scheme and not (u.scheme == "https" or (u.scheme == "http" and u.hostname in ("localhost", "127.0.0.1"))):
            raise ValueError(f"base_url must be https:// (or http://localhost for dev), got {data.get('base_url')!r}; edit config.json")
    return data


def _save(name: str, data: dict, d: Path | None) -> None:
    d = d or app_dir()
    d.mkdir(parents=True, exist_ok=True)
    (d / name).write_text(json.dumps(data), encoding="utf-8")


def load_config(d: Path | None = None) -> dict: return _load("config.json", DEFAULT_CONFIG, d)
def save_config(c: dict, d: Path | None = None) -> None: _save("config.json", c, d)
def load_state(d: Path | None = None) -> dict: return _load("state.json", DEFAULT_STATE, d)
def save_state(s: dict, d: Path | None = None) -> None: _save("state.json", s, d)

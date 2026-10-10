"""Release notes: VERSION at the repo root + changelog/<version>.md, posted to Discord once per version."""
import logging
from datetime import datetime, timezone
from pathlib import Path

from sqlalchemy.exc import IntegrityError

from . import db
from .channels import split_message
from .models import Setting

logger = logging.getLogger("phoenix-order-bot")
ROOT = Path(__file__).resolve().parents[2]
NO_CHANNEL = "no channel configured: set the Changelog channel (or Officer announcements) in Settings"


def read_version(root: Path = ROOT) -> str:
    try:
        return (root / "VERSION").read_text().strip() or "unknown"
    except OSError:
        return "unknown"


def _key(version: str) -> tuple:
    return tuple(int(p) if p.isdigit() else 0 for p in version.split("."))


def entries(root: Path = ROOT) -> list[tuple[str, str]]:
    """(version, text) for every changelog file, oldest first."""
    found = [(p.stem, p.read_text(encoding="utf-8").strip()) for p in (root / "changelog").glob("*.md")]
    return sorted(found, key=lambda e: _key(e[0]))


async def _status(**value) -> None:
    async with db.SessionLocal() as s:
        row = await s.get(Setting, "changelog_status")
        value = {**value, "updated_at": datetime.now(timezone.utc).isoformat()}
        if row is None:
            s.add(Setting(key="changelog_status", value=value))
        else:
            row.value = value
        await s.commit()


async def announce(send, channel_id: int | None, root: Path = ROOT) -> list[str]:
    """Post each changelog entry up to VERSION that was not posted yet, oldest first. Returns the versions posted.

    A per-version settings row is the claim: its primary key makes the insert atomic across restarts and
    replicas. If posting fails the claim is removed so the next start retries.
    """
    version = read_version(root)
    if not channel_id:
        logger.warning("Changelog %s not posted: %s", version, NO_CHANNEL)
        await _status(version=version, warning=NO_CHANNEL)
        return []
    posted, warning = [], None
    for entry_version, text in entries(root):
        if _key(entry_version) > _key(version):
            continue
        key = f"changelog_posted:{entry_version}"
        async with db.SessionLocal() as s:
            s.add(Setting(key=key, value={"at": datetime.now(timezone.utc).isoformat()}))
            try:
                await s.commit()
            except IntegrityError:
                continue  # already posted (or being posted by another replica)
        try:
            for chunk in split_message(text):
                await send(chunk)
        except Exception as exc:
            logger.exception("Could not post changelog %s", entry_version)
            warning = f"changelog {entry_version} not posted ({exc}); will retry on next start. The bot needs Send Messages and Embed Links in that channel"
            async with db.SessionLocal() as s:
                row = await s.get(Setting, key)
                if row:
                    await s.delete(row)
                    await s.commit()
            break
        posted.append(entry_version)
    await _status(version=version, warning=warning)
    return posted

"""Release notes: VERSION/changelog files and the once-only Discord post (mocks only, no live Discord)."""
import logging

import pytest
from sqlalchemy import select

from backend.app import changelog
from backend.app.models import Setting


@pytest.fixture(autouse=True)
def bridge(monkeypatch, sessions):
    monkeypatch.setattr(changelog.db, "SessionLocal", sessions)


@pytest.fixture
def root(tmp_path):
    (tmp_path / "changelog").mkdir()
    (tmp_path / "VERSION").write_text("1.10.0\n")
    for version in ("1.2.0", "1.10.0", "1.0.0", "2.0.0"):
        (tmp_path / "changelog" / f"{version}.md").write_text(f"notes {version}")
    return tmp_path


def sender():
    sent = []

    async def send(text):
        sent.append(text)
    return sent, send


def test_repo_version_has_changelog_entry():
    assert (changelog.ROOT / "changelog" / f"{changelog.read_version()}.md").is_file(), "bump VERSION => add changelog/<version>.md"


def test_repo_changelog_posts_fit_discord_limit():
    from backend.app.channels import split_message
    assert all(len(c) < 2000 for _, text in changelog.entries() for c in split_message(text))


def test_version_and_entries_sorted(root):
    assert changelog.read_version(root) == "1.10.0"
    assert [v for v, _ in changelog.entries(root)] == ["1.0.0", "1.2.0", "1.10.0", "2.0.0"]


async def test_skipped_versions_post_oldest_first_once(root, db):
    sent, send = sender()
    assert await changelog.announce(send, 5, root) == ["1.0.0", "1.2.0", "1.10.0"]  # 2.0.0 is newer than VERSION
    assert sent == ["notes 1.0.0", "notes 1.2.0", "notes 1.10.0"]
    assert await changelog.announce(send, 5, root) == []  # restart: nothing again
    assert len(sent) == 3
    (status,) = (await db.scalars(select(Setting).where(Setting.key == "changelog_status"))).all()
    assert status.value["warning"] is None


async def test_long_entry_split_under_limit(root):
    (root / "changelog" / "1.10.0.md").write_text("\n".join("line " * 30 for _ in range(40)))
    sent, send = sender()
    await changelog.announce(send, 5, root)
    assert len(sent) > 3 and all(len(m) < 2000 for m in sent)


async def test_no_channel_warns_and_posts_nothing(root, db, caplog):
    sent, send = sender()
    with caplog.at_level(logging.WARNING, logger="phoenix-order-bot"):
        assert await changelog.announce(send, None, root) == []
    assert "no channel configured" in caplog.text and not sent
    status = await db.get(Setting, "changelog_status")
    assert "no channel configured" in status.value["warning"]
    assert await db.get(Setting, "changelog_posted:1.0.0") is None  # still pending once a channel is set


async def test_failure_releases_claim_and_retries(root, db):
    async def boom(_):
        raise RuntimeError("Missing Permissions")
    assert await changelog.announce(boom, 5, root) == []
    assert await db.get(Setting, "changelog_posted:1.0.0") is None
    assert "Missing Permissions" in (await db.get(Setting, "changelog_status")).value["warning"]
    sent, send = sender()
    assert await changelog.announce(send, 5, root) == ["1.0.0", "1.2.0", "1.10.0"]


async def test_missing_changelog_dir_is_harmless(tmp_path):
    (tmp_path / "VERSION").write_text("1.0.0")
    assert changelog.entries(tmp_path) == []
    sent, send = sender()
    assert await changelog.announce(send, 5, tmp_path) == [] and not sent


async def test_version_endpoint(client):
    r = await client.get("/api/version")
    assert r.status_code == 200 and r.json() == {"version": changelog.read_version()}


@pytest.mark.parametrize("own,officer,expected", [(7, 8, 7), (None, 8, 8), (None, None, None)])
async def test_bot_channel_fallback(monkeypatch, own, officer, expected):
    bot = pytest.importorskip("bot")
    seen = {}

    async def fake_announce(send, channel_id):
        seen["channel"] = channel_id
        seen["send"] = send

    async def overrides():
        return {}

    async def messageable(guild, channel_id):
        return type("C", (), {"send": staticmethod(lambda t: None)})()

    monkeypatch.setattr(bot, "bot_sync", type("S", (), {"channel_overrides": staticmethod(overrides)}))
    monkeypatch.setattr(bot, "changelog_announced", False)
    monkeypatch.setattr(bot, "apply_channel_overrides", lambda o: None)
    monkeypatch.setattr(bot, "get_messageable_channel", messageable)
    monkeypatch.setattr(bot.bot, "get_guild", lambda gid: object())
    monkeypatch.setattr(changelog, "announce", fake_announce)
    originals = (bot.config.changelog_channel_id, bot.config.officer_announcement_channel_id)
    object.__setattr__(bot.config, "changelog_channel_id", own)
    object.__setattr__(bot.config, "officer_announcement_channel_id", officer)
    try:
        await bot.announce_changelog()
    finally:
        object.__setattr__(bot.config, "changelog_channel_id", originals[0])
        object.__setattr__(bot.config, "officer_announcement_channel_id", originals[1])
    assert seen["channel"] == expected
    assert (seen["send"] is None) == (expected is None)

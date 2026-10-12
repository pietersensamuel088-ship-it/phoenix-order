"""Pure helpers and event guards in bot.py (imported without connecting to Discord)."""
from types import SimpleNamespace

import pytest

bot = pytest.importorskip("bot")

from backend.app.channels import CHANNEL_KEYS  # noqa: E402

MAIN = SimpleNamespace(id=1000)
OTHER = SimpleNamespace(id=2000)


def test_every_website_channel_setting_exists_on_the_bot():
    assert CHANNEL_KEYS <= set(bot.CHANNEL_DEFAULTS)


def test_is_main_guild():
    assert bot.config.guild_id == 1000
    assert bot.is_main_guild(MAIN) is True
    assert bot.is_main_guild(OTHER) is False
    assert bot.is_main_guild(None) is False


class Recorder:
    def __init__(self):
        self.calls = []

    def __getattr__(self, name):
        async def record(*args, **kwargs):
            self.calls.append(name)
        return record


@pytest.fixture
def recorder(monkeypatch):
    recorder = Recorder()
    monkeypatch.setattr(bot, "bot_sync", recorder)
    monkeypatch.setattr(bot, "send_welcome", recorder.send_welcome)
    return recorder


def member(guild, member_id=7, roles=()):
    return SimpleNamespace(id=member_id, guild=guild, roles=[SimpleNamespace(id=r) for r in roles])


async def test_events_from_another_server_do_not_touch_the_platform(recorder):
    # Regression: the bot is also in other servers (e.g. a test server). A role change or leave
    # there overwrote the member's roles / marked them as left, and a role edit there ran
    # sync_auto_ranks with that server's roles, deactivating every auto rank of the real server.
    await bot.on_member_join(member(OTHER))
    await bot.on_member_update(member(OTHER, roles=[1]), member(OTHER, roles=[2]))
    await bot.on_member_remove(member(OTHER))
    role = SimpleNamespace(guild=OTHER)
    await bot.on_guild_role_create(role)
    await bot.on_guild_role_update(role, role)
    await bot.on_guild_role_delete(role)
    assert recorder.calls == []


async def test_events_from_the_main_server_are_synced(recorder, monkeypatch):
    async def no_audit_log(**kwargs):
        if False:
            yield
    await bot.on_member_join(member(MAIN))
    await bot.on_member_update(member(MAIN, roles=[1]), member(MAIN, roles=[2]))
    role = SimpleNamespace(guild=MAIN)
    await bot.on_guild_role_update(role, role)
    gone = member(SimpleNamespace(id=1000, audit_logs=no_audit_log))
    await bot.on_member_remove(gone)
    assert recorder.calls == ["send_welcome", "upsert_member", "upsert_member", "log", "sync_roles", "mark_left"]


@pytest.mark.parametrize("action,channel", [
    ("mutiny_staff_entry", "mutiny_staff_login_channel_id"),
    ("mutiny_command_copied", "mutiny_command_copy_channel_id"),
    ("staff_login", "member_login_log_channel_id"),
    ("member_loa_request", "member_login_log_channel_id"),
    ("ticket_reply", "ticket_log_channel_id"),
    ("steam_linked", "steam_link_log_channel_id"),
    ("steam_unlinked_by_staff", "steam_unlink_log_channel_id"),
    ("blacklist_removed", "blacklist_removal_log_channel_id"),
    ("blacklist_remove_failed", "blacklist_removal_log_channel_id"),
    ("loa_ended", "loa_action_log_channel_id"),
    ("base_updated", "base_change_log_channel_id"),
    ("channel_purged", "purge_log_channel_id"),
    ("promote", "audit_log_channel_id"),
])
def test_audit_channel_routing(action, channel):
    assert bot.audit_channel_for(action) == getattr(bot.config, channel)


def test_labelled_sections():
    text = "**👤 Name**\nBad Guy\n\n**🆔 SteamID64**\n76561198000000000\n**Reason**\nline one\nline two"
    assert bot.labelled_sections(text) == {"name": "Bad Guy", "steamid64": "76561198000000000", "reason": "line one\nline two"}


def fake_message(content="", embeds=()):
    return SimpleNamespace(id=99, content=content, embeds=list(embeds), author=SimpleNamespace(id=5), channel=SimpleNamespace(id=6), created_at=None)


def test_parse_plain_text_blacklist_post():
    record = bot.parse_blacklist_message(fake_message("Name: Bad Guy\nSteamID64: **76561198000000000**\nReason: Raiding"))
    assert record["steam_id64"] == "76561198000000000"
    assert record["in_game_name"] == "Bad Guy"
    assert record["reason"] == "Raiding"
    assert record["message_id"] == 99 and record["public_id"] is None


def test_parse_bot_blacklist_embed():
    fields = [SimpleNamespace(name=n, value=v) for n, v in [
        ("Blacklist ID", "PO-BL-0007"), ("🎮 Steam Name", "Baddie"), ("In-game Name", "Not provided"),
        ("SteamID64", "`76561198000000000`"), ("Steam Profile", "[Open Profile](https://steamcommunity.com/profiles/76561198000000000)"),
        ("Reason", "Griefing"), ("🛡️ Blacklisted By", "<@123>"), ("Status", "Removed"),
    ]]
    embed = SimpleNamespace(fields=fields, title="✅ Phoenix Order Blacklist Removed", description=None, thumbnail=None)
    record = bot.parse_blacklist_message(fake_message(embeds=[embed]))
    assert record["public_id"] == "PO-BL-0007"
    assert record["active"] is False
    assert record["created_by"] == 123
    assert record["in_game_name"] is None
    assert record["steam_snapshot"]["profile_url"] == "https://steamcommunity.com/profiles/76561198000000000"


def test_unrelated_message_is_not_a_blacklist():
    assert bot.parse_blacklist_message(fake_message("gm everyone")) is None


def test_apply_channel_overrides_ignores_bad_values():
    # Regression: "²²" passed isdigit() and crashed int(), so one bad value stopped every override from applying.
    original = {field: getattr(bot.config, field) for field in bot.CHANNEL_DEFAULTS}
    try:
        bot.apply_channel_overrides({"welcome_channel_id": "123456789012345678", "rules_channel_id": "²²"})
        assert bot.config.welcome_channel_id == 123456789012345678
        assert bot.config.rules_channel_id == bot.CHANNEL_DEFAULTS["rules_channel_id"]
        bot.apply_channel_overrides({})
        assert bot.config.welcome_channel_id == bot.CHANNEL_DEFAULTS["welcome_channel_id"]
    finally:
        for field, value in original.items():
            object.__setattr__(bot.config, field, value)


def test_base_embed_hides_password_and_password_embed_shows_it():
    info = bot.BaseInfo(party_name="Party X", party_password="s3cret", base_location="Loc Y", updated_at="now")
    base = bot.build_base_embed(info).description
    assert "Party X" in base and "Loc Y" in base and "s3cret" not in base
    embed = bot.build_password_embed(info, "Bob")
    assert "s3cret" in embed.description and "Party X" in embed.description and "Bob" in embed.footer.text


def test_daily_password_channel_defaults():
    assert bot.CHANNEL_DEFAULTS["daily_password_channel_id"] == 1516016435850252294


@pytest.mark.asyncio
async def test_handle_base_update_posts_password_only_when_changed(monkeypatch):
    sent = []
    info = bot.BaseInfo(party_name="P", party_password="old", base_location="L")
    monkeypatch.setattr(bot, "load_base_info", lambda: bot.BaseInfo(**vars(info)))
    monkeypatch.setattr(bot, "save_base_info", lambda i: None)
    async def fake_post(guild, i): return "updated"
    async def fake_pw(guild, i, name): sent.append(i.party_password)
    monkeypatch.setattr(bot, "post_or_update_base_embed", fake_post)
    monkeypatch.setattr(bot, "post_password_embed", fake_pw)
    monkeypatch.setattr(bot, "bot_sync", Recorder())
    actor = SimpleNamespace(id=1, display_name="Bob")
    for payload in ({"party_password": "old"}, {"party_name": "Q"}, {"party_password": "new"}):
        await bot.handle_base_update(None, actor, {"payload": payload})
    assert sent == ["new"]

import asyncio
import json
import logging
import os
import re
from dataclasses import asdict, dataclass
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlparse
from zoneinfo import ZoneInfo

import discord
import aiohttp
from discord import app_commands
from discord.ext import commands, tasks
from dotenv import load_dotenv

from spin import spin_group

# The bridge is deliberately optional for existing single-bot deployments.  In
# Docker it is installed and gives the website a durable, token-free Discord API.
try:
    from backend.app import bot_sync
    from backend.app import discord_tickets_bot
except ImportError:  # pragma: no cover - legacy bot-only installation
    bot_sync = None
    discord_tickets_bot = None


load_dotenv()

STATE_PATH = Path(__file__).with_name("base_info_state.json")
BLACKLIST_STATE_PATH = Path(__file__).with_name("blacklist_state.json")
LOA_STATE_PATH = Path(__file__).with_name("loa_state.json")
PHOENIX_COLOR = discord.Color.from_rgb(255, 104, 31)
BLACKLIST_COLOR = discord.Color.from_rgb(224, 54, 54)
LOA_COLOR = discord.Color.from_rgb(88, 101, 242)
LOA_ACTIVE_COLOR = discord.Color.from_rgb(46, 204, 113)
LOA_DAYS = 20
LOCAL_TZ = ZoneInfo("Africa/Johannesburg")


def required_env(name: str) -> str:
    value = os.getenv(name)
    if not value:
        raise RuntimeError(f"Missing required environment variable: {name}")
    return value


def optional_int_env(name: str) -> int | None:
    value = os.getenv(name)
    if not value:
        return None
    try:
        return int(value)
    except ValueError as exc:
        raise RuntimeError(f"{name} must be a Discord ID number.") from exc


@dataclass(frozen=True)
class BotConfig:
    token: str
    steam_api_key: str
    guild_id: int | None
    welcome_channel_id: int | None
    rules_channel_id: int | None
    application_channel_id: int | None
    base_information_channel_id: int | None
    blacklist_channel_id: int | None
    loa_application_channel_id: int | None
    loa_log_channel_id: int | None
    audit_log_channel_id: int
    blacklist_removal_log_channel_id: int
    loa_action_log_channel_id: int
    base_change_log_channel_id: int
    purge_log_channel_id: int
    member_login_log_channel_id: int
    mutiny_staff_login_channel_id: int
    mutiny_command_copy_channel_id: int
    ticket_log_channel_id: int
    steam_link_log_channel_id: int
    steam_unlink_log_channel_id: int
    announcement_channel_id: int | None
    officer_announcement_channel_id: int | None
    changelog_channel_id: int | None
    scanner_alert_channel_id: int | None
    territory_alert_channel_id: int | None
    payout_alert_channel_id: int | None
    raid_alert_channel_id: int | None
    defender_role_id: int | None
    meeting_reminder_role_id: int | None
    loa_role_id: int | None
    temp_party_role_id: int | None
    temp_party_log_channel_id: int | None
    daily_password_channel_id: int | None
    phoenix_logo_url: str
    command_prefix: str
    log_level: str


config = BotConfig(
    token=required_env("DISCORD_TOKEN"),
    steam_api_key=os.getenv("STEAM_API_KEY", ""),
    guild_id=optional_int_env("DISCORD_GUILD_ID"),
    welcome_channel_id=optional_int_env("WELCOME_CHANNEL_ID"),
    rules_channel_id=optional_int_env("RULES_CHANNEL_ID"),
    application_channel_id=optional_int_env("APPLICATION_CHANNEL_ID"),
    base_information_channel_id=optional_int_env("BASE_INFORMATION_CHANNEL_ID"),
    blacklist_channel_id=optional_int_env("BLACKLIST_CHANNEL_ID"),
    loa_application_channel_id=optional_int_env("LOA_APPLICATION_CHANNEL_ID"),
    loa_log_channel_id=optional_int_env("LOA_LOG_CHANNEL_ID"),
    audit_log_channel_id=optional_int_env("AUDIT_LOG_CHANNEL_ID") or 1555890491973963907,
    blacklist_removal_log_channel_id=optional_int_env("BLACKLIST_REMOVAL_LOG_CHANNEL_ID") or 1555974203449024582,
    loa_action_log_channel_id=optional_int_env("LOA_ACTION_LOG_CHANNEL_ID") or 1555974271367389255,
    base_change_log_channel_id=optional_int_env("BASE_CHANGE_LOG_CHANNEL_ID") or 1555974339675947170,
    purge_log_channel_id=optional_int_env("PURGE_LOG_CHANNEL_ID") or 1555974711446609990,
    member_login_log_channel_id=optional_int_env("MEMBER_LOGIN_LOG_CHANNEL_ID") or 1556189585946579076,
    mutiny_staff_login_channel_id=optional_int_env("MUTINY_STAFF_LOGIN_CHANNEL_ID") or 1559063076098285578,
    mutiny_command_copy_channel_id=optional_int_env("MUTINY_COMMAND_COPY_CHANNEL_ID") or 1559063203810508931,
    ticket_log_channel_id=optional_int_env("TICKET_LOG_CHANNEL_ID") or 1556245223083090071,
    steam_link_log_channel_id=optional_int_env("STEAM_LINK_LOG_CHANNEL_ID") or 1556268404069892216,
    steam_unlink_log_channel_id=optional_int_env("STEAM_UNLINK_LOG_CHANNEL_ID") or 1556268762431229993,
    announcement_channel_id=optional_int_env("ANNOUNCEMENT_CHANNEL_ID"),
    officer_announcement_channel_id=optional_int_env("OFFICER_ANNOUNCEMENT_CHANNEL_ID"),
    changelog_channel_id=optional_int_env("CHANGELOG_CHANNEL_ID"),
    scanner_alert_channel_id=optional_int_env("SCANNER_ALERT_CHANNEL_ID") or 1520162455982968993,
    territory_alert_channel_id=optional_int_env("TERRITORY_ALERT_CHANNEL_ID") or 1554182782714904636,
    payout_alert_channel_id=optional_int_env("PAYOUT_ALERT_CHANNEL_ID") or 1516016435850252291,
    raid_alert_channel_id=optional_int_env("RAID_ALERT_CHANNEL_ID") or 1551253071345225788,  # gang chat
    defender_role_id=optional_int_env("DEFENDER_ROLE_ID") or 1516016433862148291,  # pinged on scanner trips and raids
    meeting_reminder_role_id=optional_int_env("MEETING_REMINDER_ROLE_ID") or 1516016434059149472,
    loa_role_id=optional_int_env("LOA_ROLE_ID"),
    temp_party_role_id=optional_int_env("TEMP_PARTY_ROLE_ID"),
    temp_party_log_channel_id=optional_int_env("TEMP_PARTY_LOG_CHANNEL_ID"),
    daily_password_channel_id=optional_int_env("DAILY_PASSWORD_CHANNEL_ID") or 1516016435850252294,
    phoenix_logo_url=os.getenv("PHOENIX_LOGO_URL", ""),
    command_prefix=os.getenv("COMMAND_PREFIX", "!"),
    log_level=os.getenv("LOG_LEVEL", "INFO").upper(),
)

logging.basicConfig(
    level=getattr(logging, config.log_level, logging.INFO),
    format="%(asctime)s %(levelname)s %(name)s: %(message)s",
)
logger = logging.getLogger("phoenix-order-bot")

intents = discord.Intents.default()
intents.members = True
intents.presences = True  # needs Presence Intent enabled in the Developer Portal
intents.message_content = True

bot = commands.Bot(command_prefix=config.command_prefix, intents=intents)
COMMAND_GUILD = discord.Object(id=config.guild_id) if config.guild_id else None
bot.tree.add_command(spin_group, guild=COMMAND_GUILD)
if discord_tickets_bot is not None:
    bot.tree.add_command(discord_tickets_bot.ticket_group, guild=COMMAND_GUILD)
loa_view_registered = False
ticket_views_registered = False


@dataclass
class BaseInfo:
    party_name: str = "Phoenix Order"
    party_password: str = "Ask a Phoenix Order leader"
    base_location: str = "Phoenix Order base"
    message_id: int | None = None
    channel_id: int | None = None
    updated_by: str = "Phoenix Order Bot"
    updated_at: str = ""


@dataclass(frozen=True)
class SteamPlayer:
    steam_id64: str
    persona_name: str
    profile_url: str
    avatar_url: str


@dataclass(frozen=True)
class SteamDeepProfile:
    steam_id64: str
    persona_name: str
    real_name: str
    status: str
    last_online: str
    game: str
    game_id: str
    server_ip: str
    visibility: str
    profile_state: str
    created: str
    country: str
    region: str
    city_id: str
    avatar_url: str


def now_label() -> str:
    return datetime.now(LOCAL_TZ).strftime("%d/%m/%Y at %H:%M")


def footer_time_label() -> str:
    return datetime.now(LOCAL_TZ).strftime("Today at %H:%M")


def load_base_info() -> BaseInfo:
    if not STATE_PATH.exists():
        info = BaseInfo(updated_at=now_label())
        save_base_info(info)
        return info

    with STATE_PATH.open("r", encoding="utf-8") as state_file:
        data = json.load(state_file)

    defaults = asdict(BaseInfo())
    known_data = {key: value for key, value in data.items() if key in defaults}
    return BaseInfo(**{**defaults, **known_data})


def save_base_info(info: BaseInfo) -> None:
    with STATE_PATH.open("w", encoding="utf-8") as state_file:
        json.dump(asdict(info), state_file, indent=2)


def load_blacklist_state() -> dict[str, int]:
    if not BLACKLIST_STATE_PATH.exists():
        return {"next_id": 1}

    with BLACKLIST_STATE_PATH.open("r", encoding="utf-8") as state_file:
        data = json.load(state_file)

    next_id = data.get("next_id", 1)
    if not isinstance(next_id, int) or next_id < 1:
        next_id = 1
    return {"next_id": next_id}


def next_blacklist_id() -> str:
    state = load_blacklist_state()
    current_id = state["next_id"]
    state["next_id"] = current_id + 1

    with BLACKLIST_STATE_PATH.open("w", encoding="utf-8") as state_file:
        json.dump(state, state_file, indent=2)

    return f"PO-BL-{current_id:04d}"


def load_loa_state() -> dict[str, str]:
    if not LOA_STATE_PATH.exists():
        return {}

    with LOA_STATE_PATH.open("r", encoding="utf-8") as state_file:
        data = json.load(state_file)

    if not isinstance(data, dict):
        return {}
    return {str(key): str(value) for key, value in data.items()}


def save_loa_state(state: dict[str, str]) -> None:
    with LOA_STATE_PATH.open("w", encoding="utf-8") as state_file:
        json.dump(state, state_file, indent=2)


def loa_state_key(guild_id: int, member_id: int) -> str:
    return f"{guild_id}:{member_id}"


def save_loa_expiry(member: discord.Member, expires_at: datetime) -> None:
    state = load_loa_state()
    state[loa_state_key(member.guild.id, member.id)] = expires_at.isoformat()
    save_loa_state(state)


def is_valid_url(value: str) -> bool:
    parsed = urlparse(value)
    return parsed.scheme in {"http", "https"} and bool(parsed.netloc)


def channel_mention(channel_id: int | None, fallback: str) -> str:
    return f"<#{channel_id}>" if channel_id else fallback


def get_phoenix_logo_url() -> str:
    if config.phoenix_logo_url and is_valid_url(config.phoenix_logo_url):
        return config.phoenix_logo_url
    if bot.user:
        return bot.user.display_avatar.url
    return ""


def build_welcome_embed(member: discord.Member) -> discord.Embed:
    rules_channel = channel_mention(config.rules_channel_id, "the rules channel")
    application_channel = channel_mention(
        config.application_channel_id,
        "the applications channel",
    )

    embed = discord.Embed(
        title="Welcome to the Phoenix Order gang",
        description=(
            f"{member.mention}, read the rules below in {rules_channel}, "
            f"and complete your application in {application_channel}."
        ),
        color=discord.Color.orange(),
    )
    embed.set_thumbnail(url=member.display_avatar.url)
    embed.set_footer(text=f"Member #{member.guild.member_count}")
    return embed


def build_base_embed(info: BaseInfo) -> discord.Embed:
    embed = discord.Embed(
        title="🦅 Phoenix Order Base Information",
        color=PHOENIX_COLOR,
    )
    embed.description = (
        f"🎉 **Party Name**\n{info.party_name}\n\n"
        f"📍 **Base Location**\n{info.base_location}"
    )
    logo_url = get_phoenix_logo_url()
    if logo_url:
        embed.set_thumbnail(url=logo_url)
    embed.set_footer(
        text=f"Use /updatebase to change this information • Last updated • {info.updated_at}"
    )
    return embed


def build_password_embed(info: BaseInfo, actor_name: str) -> discord.Embed:
    embed = discord.Embed(
        title="🔐 New Party Password",
        description=f"🎉 **Party Name**\n{info.party_name}\n\n🔑 **Party Password**\n{info.party_password}",
        color=PHOENIX_COLOR,
    )
    logo_url = get_phoenix_logo_url()
    if logo_url:
        embed.set_thumbnail(url=logo_url)
    embed.set_footer(text=f"Set by {actor_name} • {info.updated_at}")
    return embed


def build_blacklist_embed(
    blacklist_id: str,
    player: SteamPlayer,
    in_game_name: str | None,
    reason: str,
    blacklisted_by: discord.abc.User,
    active: bool = True,
    removed_by: discord.abc.User | None = None,
) -> discord.Embed:
    time_label = now_label()

    embed = discord.Embed(
        title="❌ Phoenix Order Blacklist" if active else "✅ Phoenix Order Blacklist Removed",
        description="This player is blacklisted from the Phoenix Order gang/base." if active else "This blacklist entry has been removed by Phoenix Order staff.",
        color=BLACKLIST_COLOR if active else discord.Color.dark_grey(),
    )
    embed.add_field(name="Blacklist ID", value=blacklist_id, inline=True)
    embed.add_field(name="🎮 Steam Name", value=player.persona_name, inline=True)
    embed.add_field(name="In-game Name", value=in_game_name or "Not provided", inline=True)
    embed.add_field(name="SteamID64", value=f"`{player.steam_id64}`", inline=False)
    embed.add_field(
        name="Steam Profile",
        value=f"[Open Profile]({player.profile_url})",
        inline=False,
    )
    embed.add_field(name="Reason", value=reason, inline=False)
    embed.add_field(name="🛡️ Blacklisted By", value=blacklisted_by.mention, inline=False)
    embed.add_field(name="Status", value="Active" if active else "Removed", inline=True)
    if removed_by:
        embed.add_field(name="Removed By", value=removed_by.mention, inline=True)
    embed.add_field(name="🕘 Time", value=time_label, inline=False)
    embed.set_thumbnail(url=player.avatar_url)
    embed.set_footer(text=f"Phoenix Order blacklist system • {footer_time_label()}")
    return embed


def steam_status_label(value: int | None) -> str:
    statuses = {
        0: "Offline",
        1: "Online",
        2: "Busy",
        3: "Away",
        4: "Snooze",
        5: "Looking to trade",
        6: "Looking to play",
    }
    return statuses.get(value, "Hidden")


def steam_timestamp_label(value: int | None) -> str:
    if not value:
        return "Hidden"
    timestamp = datetime.fromtimestamp(value, tz=ZoneInfo("UTC"))
    return timestamp.strftime("%Y-%m-%d %H:%M UTC")


def steam_text(value: object, fallback: str = "Hidden") -> str:
    if value is None or value == "":
        return fallback
    return str(value)


def build_steam_deep_profile_embed(profile: SteamDeepProfile) -> discord.Embed:
    embed = discord.Embed(
        title="🔍 Phoenix Steam Deep Profile",
        description=f"**{profile.persona_name}**",
        color=PHOENIX_COLOR,
    )
    embed.add_field(name="👤 Name", value=profile.persona_name, inline=True)
    embed.add_field(name="🆔 SteamID64", value=profile.steam_id64, inline=True)
    embed.add_field(name="🔴 Real Name", value=profile.real_name, inline=True)
    embed.add_field(name="🟢 Status", value=profile.status, inline=True)
    embed.add_field(name="⌚ Last Online", value=profile.last_online, inline=True)
    embed.add_field(name="🎮 Game", value=profile.game, inline=True)
    embed.add_field(name="🎮 Game ID", value=profile.game_id, inline=True)
    embed.add_field(name="🌐 Server IP", value=profile.server_ip, inline=True)
    embed.add_field(name="🔒 Visibility", value=profile.visibility, inline=True)
    embed.add_field(name="📊 Profile State", value=profile.profile_state, inline=True)
    embed.add_field(name="📅 Created", value=profile.created, inline=True)
    embed.add_field(name="🌍 Country", value=profile.country, inline=True)
    embed.add_field(name="🗺️ Region", value=profile.region, inline=True)
    embed.add_field(name="📍 City ID", value=profile.city_id, inline=True)
    if profile.avatar_url:
        embed.set_thumbnail(url=profile.avatar_url)
    embed.set_footer(text="Phoenix Order Steam API Deep Intelligence System")
    return embed


def build_loa_request_embed() -> discord.Embed:
    embed = discord.Embed(
        title="📅 Phoenix Order LOA Applications",
        description=(
            "Need time away? Click the button below to request LOA.\n\n"
            "Please include a clear reason, start date, end date, and any extra "
            "notes staff should know."
        ),
        color=LOA_COLOR,
    )
    logo_url = get_phoenix_logo_url()
    if logo_url:
        embed.set_thumbnail(url=logo_url)
    embed.set_footer(text=f"Use the button below to request LOA • {now_label()}")
    return embed


def build_loa_log_embed(
    member: discord.Member,
    reason: str,
    start_date: str,
    end_date: str,
    notes: str,
    expires_at: datetime,
    status: str = "Active",
    action_by: discord.abc.User | None = None,
) -> discord.Embed:
    embed = discord.Embed(
        title="📅 Member On LOA" if status == "Active" else "📅 LOA Updated" if status == "Updated" else "📅 LOA Ended",
        description=f"{member.mention} is {('now marked as on LOA' if status == 'Active' else 'still marked as on LOA' if status == 'Updated' else 'no longer marked as on LOA')}.",
        color=LOA_ACTIVE_COLOR if status != "Ended" else discord.Color.dark_grey(),
    )
    embed.add_field(name="Member", value=f"{member.display_name}, ({member.id})", inline=False)
    embed.add_field(name="Nickname", value=member.nick or "No nickname set", inline=False)
    embed.add_field(name="📅 Start Date", value=start_date, inline=True)
    embed.add_field(name="📅 End Date", value=end_date, inline=True)
    embed.add_field(name="📝 Notes", value=notes or reason, inline=False)
    embed.add_field(name="Status", value=status, inline=True)
    if action_by:
        embed.add_field(name="Managed By", value=action_by.mention, inline=True)
    embed.add_field(
        name="LOA Role Expires",
        value=expires_at.strftime("%d/%m/%Y at %H:%M"),
        inline=False,
    )
    embed.set_thumbnail(url=member.display_avatar.url)
    embed.set_footer(text=f"LOA status posted by Phoenix Order Bot • {now_label()}")
    return embed


class LOARequestModal(discord.ui.Modal, title="Request LOA"):
    reason = discord.ui.TextInput(
        label="Reason for LOA",
        style=discord.TextStyle.paragraph,
        required=True,
        max_length=900,
    )
    start_date = discord.ui.TextInput(
        label="Start date",
        placeholder="Example: 2026-05-25",
        required=True,
        max_length=20,
    )
    end_date = discord.ui.TextInput(
        label="End date",
        placeholder="Example: 2026-05-30",
        required=True,
        max_length=20,
    )
    notes = discord.ui.TextInput(
        label="Notes",
        style=discord.TextStyle.paragraph,
        required=False,
        max_length=900,
    )

    async def on_submit(self, interaction: discord.Interaction) -> None:
        if not interaction.guild or not isinstance(interaction.user, discord.Member):
            await interaction.response.send_message(
                "This form can only be submitted inside a server.",
                ephemeral=True,
            )
            return

        missing = []
        if not config.loa_log_channel_id:
            missing.append("LOA_LOG_CHANNEL_ID")
        if not config.loa_role_id:
            missing.append("LOA_ROLE_ID")
        if missing:
            await interaction.response.send_message(
                f"Missing config in .env: {', '.join(missing)}.",
                ephemeral=True,
            )
            return

        role = interaction.guild.get_role(config.loa_role_id)
        if role is None:
            await interaction.response.send_message(
                "LOA_ROLE_ID does not match a role in this server.",
                ephemeral=True,
            )
            return

        expires_at = datetime.now(LOCAL_TZ) + timedelta(days=LOA_DAYS)
        await interaction.user.add_roles(role, reason="Phoenix Order LOA request")
        save_loa_expiry(interaction.user, expires_at)
        embed = build_loa_log_embed(
            member=interaction.user,
            reason=str(self.reason.value),
            start_date=str(self.start_date.value),
            end_date=str(self.end_date.value),
            notes=str(self.notes.value),
            expires_at=expires_at,
        )
        channel = await get_messageable_channel(interaction.guild, config.loa_log_channel_id)
        message = await channel.send(embed=embed)
        if bot_sync:
            await bot_sync.record_loa(
                interaction.user.id,
                str(self.reason.value),
                None,
                expires_at,
                interaction.user.id,
                config.loa_log_channel_id,
                message.id,
            )

        await interaction.response.send_message(
            f"LOA submitted. You have been given the {role.mention} role for {LOA_DAYS} days.",
            ephemeral=True,
        )


class LOARequestView(discord.ui.View):
    def __init__(self) -> None:
        super().__init__(timeout=None)

    @discord.ui.button(
        label="Request LOA",
        style=discord.ButtonStyle.primary,
        emoji="📅",
        custom_id="phoenix_order:request_loa",
    )
    async def request_loa(
        self,
        interaction: discord.Interaction,
        button: discord.ui.Button,
    ) -> None:
        await interaction.response.send_modal(LOARequestModal())


async def fetch_steam_summary(steam_id64: str) -> dict:
    if not config.steam_api_key:
        raise RuntimeError("STEAM_API_KEY is not set in the bot .env file.")

    params = {
        "key": config.steam_api_key,
        "steamids": steam_id64,
    }
    async with aiohttp.ClientSession() as session:
        async with session.get(
            "https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v0002/",
            params=params,
            timeout=aiohttp.ClientTimeout(total=10),
        ) as response:
            if response.status != 200:
                raise RuntimeError(f"Steam API returned status {response.status}.")
            data = await response.json()

    players = data.get("response", {}).get("players", [])
    if not players:
        raise RuntimeError("Steam could not find a public profile for that SteamID64.")

    return players[0]


async def fetch_steam_player(steam_id64: str) -> SteamPlayer:
    player = await fetch_steam_summary(steam_id64)
    persona_name = player.get("personaname") or "Unknown Steam User"
    profile_url = player.get("profileurl") or f"https://steamcommunity.com/profiles/{steam_id64}"
    avatar_url = player.get("avatarfull") or player.get("avatarmedium") or player.get("avatar")

    if not avatar_url or not is_valid_url(avatar_url):
        avatar_url = get_phoenix_logo_url()

    return SteamPlayer(
        steam_id64=steam_id64,
        persona_name=persona_name,
        profile_url=profile_url,
        avatar_url=avatar_url,
    )


async def fetch_steam_deep_profile(steam_id64: str) -> SteamDeepProfile:
    player = await fetch_steam_summary(steam_id64)
    avatar_url = player.get("avatarfull") or player.get("avatarmedium") or player.get("avatar")
    if not avatar_url or not is_valid_url(avatar_url):
        avatar_url = get_phoenix_logo_url()

    return SteamDeepProfile(
        steam_id64=steam_id64,
        persona_name=steam_text(player.get("personaname"), "Unknown Steam User"),
        real_name=steam_text(player.get("realname")),
        status=steam_status_label(player.get("personastate")),
        last_online=steam_timestamp_label(player.get("lastlogoff")),
        game=steam_text(player.get("gameextrainfo")),
        game_id=steam_text(player.get("gameid")),
        server_ip=steam_text(player.get("gameserverip")),
        visibility=steam_text(player.get("communityvisibilitystate")),
        profile_state=steam_text(player.get("profilestate")),
        created=steam_timestamp_label(player.get("timecreated")),
        country=steam_text(player.get("loccountrycode")),
        region=steam_text(player.get("locstatecode")),
        city_id=steam_text(player.get("loccityid")),
        avatar_url=avatar_url,
    )


async def get_messageable_channel(
    guild: discord.Guild,
    channel_id: int,
) -> discord.abc.Messageable:
    channel = guild.get_channel(channel_id)
    if channel is None:
        channel = await guild.fetch_channel(channel_id)

    if not isinstance(channel, discord.abc.Messageable):
        raise TypeError("Configured channel is not messageable.")
    return channel


async def post_or_update_base_embed(
    guild: discord.Guild,
    info: BaseInfo,
) -> str:
    if not config.base_information_channel_id:
        raise RuntimeError("BASE_INFORMATION_CHANNEL_ID is not set in the bot .env file.")

    # The bot container has no volume, so base_info_state.json resets on every
    # rebuild; fall back to the message id the DB recorded after the last post.
    if not info.message_id:
        info.channel_id, info.message_id = await bot_sync.saved_base_message()

    # The JSON state can survive a server move or be copied between deployments.
    # Only attempt to edit the saved message when it belongs to this configured
    # base channel; otherwise republish in the current guild's configured channel.
    if (
        info.channel_id == config.base_information_channel_id
        and info.message_id
    ):
        try:
            channel = await get_messageable_channel(guild, info.channel_id)
            message = await channel.fetch_message(info.message_id)
            await message.edit(embed=build_base_embed(info))
            return "updated"
        except (
            discord.NotFound,
            discord.Forbidden,
            discord.HTTPException,
            discord.InvalidData,
            TypeError,
        ):
            pass

    channel = await get_messageable_channel(guild, config.base_information_channel_id)
    message = await channel.send(embed=build_base_embed(info))
    info.message_id = message.id
    info.channel_id = config.base_information_channel_id
    save_base_info(info)
    return "posted"


async def post_password_embed(guild: discord.Guild, info: BaseInfo, actor_name: str) -> None:
    try:
        channel = await get_messageable_channel(guild, config.daily_password_channel_id)
        await channel.send(embed=build_password_embed(info, actor_name))
    except Exception:
        logger.warning("Could not post the party password to channel %s", config.daily_password_channel_id, exc_info=True)


async def send_welcome(member: discord.Member) -> None:
    if not config.welcome_channel_id:
        logger.warning("WELCOME_CHANNEL_ID is not set; cannot send welcome message.")
        return

    channel = member.guild.get_channel(config.welcome_channel_id)
    if channel is None:
        channel = await member.guild.fetch_channel(config.welcome_channel_id)

    if not isinstance(channel, discord.abc.Messageable):
        logger.warning("WELCOME_CHANNEL_ID does not point to a messageable channel.")
        return

    await channel.send(embed=build_welcome_embed(member))


async def sync_member_to_platform(member: discord.Member) -> None:
    if bot_sync:
        try:
            await bot_sync.upsert_member(member)
        except Exception:
            logger.exception("Platform member sync failed for %s", member.id)


async def update_or_send_record_embed(
    guild: discord.Guild,
    channel_id: int | None,
    message_id: int | None,
    embed: discord.Embed,
) -> tuple[int, int]:
    """Edit the original operational record whenever it is still available."""
    if channel_id and message_id:
        try:
            channel = await get_messageable_channel(guild, channel_id)
            message = await channel.fetch_message(message_id)
            await message.edit(embed=embed)
            return channel_id, message.id
        except (discord.NotFound, discord.Forbidden, discord.HTTPException, discord.InvalidData, TypeError):
            pass
    if not channel_id:
        raise RuntimeError("The original Discord log channel was not recorded")
    channel = await get_messageable_channel(guild, channel_id)
    message = await channel.send(embed=embed)
    return channel_id, message.id


def steam_player_from_snapshot(steam_id64: str, snapshot: dict) -> SteamPlayer:
    return SteamPlayer(
        steam_id64=steam_id64,
        persona_name=str(snapshot.get("persona_name") or "Unknown Steam User"),
        profile_url=str(snapshot.get("profile_url") or f"https://steamcommunity.com/profiles/{steam_id64}"),
        avatar_url=str(snapshot.get("avatar_url") or get_phoenix_logo_url()),
    )


async def handle_blacklist_action(guild: discord.Guild, actor: discord.Member, action: dict) -> None:
    from backend.app.db import SessionLocal
    from backend.app.models import Blacklist

    async with SessionLocal() as db:
        record = await db.get(Blacklist, action["target_id"])
        if not record:
            raise RuntimeError("Blacklist record no longer exists")
        old_reason = record.reason
        if action["action"] == "blacklist_edit":
            if not record.active:
                raise RuntimeError("Removed blacklist entries cannot be edited")
            record.reason = str(action["payload"]["reason"])
            operation = "blacklist_updated"
        else:
            if not record.active:
                raise RuntimeError("Blacklist entry is already removed")
            record.active = False
            record.removed_by = actor.id
            record.removed_at = datetime.now(timezone.utc)
            operation = "blacklist_removed"
        player = steam_player_from_snapshot(record.steam_id64, record.steam_snapshot or {})
        issued_by = guild.get_member(record.created_by) or actor
        embed = build_blacklist_embed(
            record.public_id, player, record.in_game_name, record.reason, issued_by,
            active=record.active, removed_by=actor if not record.active else None,
        )
        channel_id, message_id = await update_or_send_record_embed(guild, record.channel_id or config.blacklist_channel_id, record.message_id, embed)
        record.channel_id, record.message_id = channel_id, message_id
        await db.commit()
    await bot_sync.log(
        operation, actor.id, None,
        str(action["payload"].get("reason") or "Blacklist record changed"),
        {"blacklist_id": record.public_id, "reason": old_reason, "active": operation != "blacklist_removed"},
        {"blacklist_id": record.public_id, "reason": record.reason, "active": record.active},
    )


async def handle_loa_action(guild: discord.Guild, actor: discord.Member, action: dict) -> None:
    from backend.app.db import SessionLocal
    from backend.app.models import Loa

    target = guild.get_member(action["target_id"])
    if not target:
        raise RuntimeError("LOA member is no longer in the guild")
    if not config.loa_log_channel_id or not config.loa_role_id:
        raise RuntimeError("LOA_LOG_CHANNEL_ID and LOA_ROLE_ID must be configured")
    role = guild.get_role(config.loa_role_id)
    if not role:
        raise RuntimeError("LOA_ROLE_ID does not match a role in this server")
    if guild.me and role >= guild.me.top_role:
        raise RuntimeError("Bot role hierarchy prevents LOA role management")

    async with SessionLocal() as db:
        record = await db.get(Loa, action["payload"].get("loa_id")) if action["action"] != "loa_create" else None
        old = None
        if action["action"] == "loa_create":
            if role not in target.roles:
                await target.add_roles(role, reason=f"Phoenix Order LOA: {action['payload']['reason']}")
            starts_at = datetime.fromisoformat(action["payload"]["starts_at"])
            ends_at = datetime.fromisoformat(action["payload"]["ends_at"])
            embed = build_loa_log_embed(target, action["payload"]["reason"], starts_at.strftime("%d/%m/%Y"), ends_at.strftime("%d/%m/%Y"), action["payload"]["reason"], ends_at, "Active", actor)
            channel_id, message_id = await update_or_send_record_embed(guild, config.loa_log_channel_id, None, embed)
            await bot_sync.record_loa(target.id, action["payload"]["reason"], starts_at, ends_at, actor.id, channel_id, message_id)
            save_loa_expiry(target, ends_at.astimezone(LOCAL_TZ))
            return
        if not record or not record.active:
            raise RuntimeError("Active LOA record no longer exists")
        old = {"reason": record.reason, "starts_at": record.starts_at.isoformat() if record.starts_at else None, "ends_at": record.ends_at.isoformat()}
        if action["action"] == "loa_edit":
            record.reason = action["payload"]["reason"]
            record.starts_at = datetime.fromisoformat(action["payload"]["starts_at"])
            record.ends_at = datetime.fromisoformat(action["payload"]["ends_at"])
            status, operation = "Updated", "loa_updated"
            save_loa_expiry(target, record.ends_at.astimezone(LOCAL_TZ))
        else:
            record.active = False
            record.ends_at = datetime.now(timezone.utc)
            status, operation = "Ended", "loa_ended"
            if role in target.roles:
                await target.remove_roles(role, reason="Phoenix Order LOA ended by staff")
            state = load_loa_state(); state.pop(f"{guild.id}:{target.id}", None); save_loa_state(state)
        embed = build_loa_log_embed(target, record.reason, record.starts_at.strftime("%d/%m/%Y") if record.starts_at else "Not recorded", record.ends_at.strftime("%d/%m/%Y"), record.reason, record.ends_at, status, actor)
        channel_id, message_id = await update_or_send_record_embed(guild, record.channel_id or config.loa_log_channel_id, record.message_id, embed)
        record.channel_id, record.message_id = channel_id, message_id
        await db.commit()
    await bot_sync.log(operation, actor.id, target.id, str(action["payload"].get("reason") or "LOA record changed"), old, {"reason": record.reason, "active": record.active, "ends_at": record.ends_at.isoformat()})


async def handle_temp_party_action(guild: discord.Guild, actor: discord.Member, action: dict) -> None:
    if not config.temp_party_role_id:
        raise RuntimeError("TEMP_PARTY_ROLE_ID must be configured")
    role = guild.get_role(config.temp_party_role_id)
    if not role:
        raise RuntimeError("TEMP_PARTY_ROLE_ID does not match a role in this server")
    if guild.me and role >= guild.me.top_role:
        raise RuntimeError("Bot role hierarchy prevents temp party role management")
    target = guild.get_member(action["target_id"])
    payload = action["payload"]
    if action["action"] == "temp_party_grant":
        if not target:
            raise RuntimeError("Temp party member is no longer in the guild")
        grant_id = await bot_sync.record_temp_party(target.id, payload["reason"], datetime.fromisoformat(payload["expires_at"]), actor.id)
        if role not in target.roles:
            try:
                await target.add_roles(role, reason=f"Phoenix Order temp party: {payload['reason']}")
            except Exception:
                await bot_sync.end_temp_party(grant_id, actor.id, "Role assignment failed")
                raise
        return
    if target and role in target.roles:
        await target.remove_roles(role, reason=f"Phoenix Order temp party ended by staff: {payload['reason']}")
    await bot_sync.end_temp_party(payload["grant_id"], actor.id, payload["reason"])


async def handle_base_update(guild: discord.Guild, actor: discord.Member, action: dict) -> None:
    previous = asdict(load_base_info())
    info = load_base_info()
    for field in ("party_name", "party_password", "base_location"):
        if field in action["payload"]:
            setattr(info, field, str(action["payload"][field]))
    info.updated_by = actor.display_name
    info.updated_at = now_label()
    save_base_info(info)
    operation = await post_or_update_base_embed(guild, info)
    await bot_sync.record_base_info(asdict(info), actor.id, "/website base-info", operation, previous)
    if "party_password" in action["payload"] and info.party_password != previous["party_password"]:
        await post_password_embed(guild, info, actor.display_name)


STEAM_ID = re.compile(r"\b\d{17}\b")


def blacklist_record(message: discord.Message, **values) -> dict:
    return {"public_id": None, "in_game_name": None, "active": True, "created_by": message.author.id, "submitted_by": None,
            "created_at": message.created_at, "steam_snapshot": {}, "channel_id": message.channel.id, "message_id": message.id, **values}


def labelled_sections(text: str) -> dict[str, str]:
    """Split "**👤 Name**\nvalue\n\n**🆔 SteamID64**\nvalue" into {"name": ..., "steamid64": ...}."""
    sections, label = {}, None
    for line in text.splitlines():
        heading = re.fullmatch(r"\*\*(.+?)\*\*\s*", line.strip())
        if heading:
            label = re.sub(r"[^a-z0-9 ]", "", heading.group(1).lower()).strip()
            sections[label] = ""
        elif label and line.strip():
            sections[label] = (sections[label] + "\n" + line.strip()).strip()
    return sections


def parse_blacklist_message(message: discord.Message) -> dict | None:
    """Read an existing blacklist post back into a record.

    Handles this bot's embeds (fields with a Blacklist ID), the older Phoenix Bot
    embeds (labelled description, no ID) and plain-text posts written by staff.
    """
    for embed in message.embeds:
        fields = {re.sub(r"[^A-Za-z0-9 ]", "", field.name).strip().lower(): field.value for field in embed.fields}
        if fields.get("blacklist id"):
            steam = STEAM_ID.search(fields.get("steamid64", ""))
            if not steam:
                continue
            profile = re.search(r"\((https?://[^)]+)\)", fields.get("steam profile", ""))
            actor = re.search(r"<@!?(\d+)>", fields.get("blacklisted by", ""))
            status = fields.get("status") or ("Removed" if "Removed" in (embed.title or "") else "Active")
            in_game = fields.get("ingame name")
            return blacklist_record(
                message, public_id=fields["blacklist id"].strip(), steam_id64=steam.group(0),
                in_game_name=None if not in_game or in_game == "Not provided" else in_game[:100],
                reason=fields.get("reason") or "No reason recorded", active=status.strip().lower() == "active",
                created_by=int(actor.group(1)) if actor else message.author.id,
                steam_snapshot={"persona_name": fields.get("steam name"), "profile_url": profile.group(1) if profile else None, "avatar_url": embed.thumbnail.url if embed.thumbnail else None},
            )
        sections = labelled_sections(embed.description or "")
        if "steamid64" in sections or "blacklist" in (embed.title or "").lower():
            steam = STEAM_ID.search(sections.get("steamid64", ""))
            return blacklist_record(
                message, steam_id64=steam.group(0) if steam else None, in_game_name=(sections.get("name") or None) and sections["name"][:100],
                reason=sections.get("reason") or "No reason recorded", submitted_by=sections.get("submitted by"),
            )
    content = message.content or ""
    if re.search(r"steamid64\s*:", content, re.IGNORECASE):
        def value(label: str) -> str | None:
            match = re.search(rf"{label}\s*:\s*\**(.+?)\**\s*$", content, re.IGNORECASE | re.MULTILINE)
            return match.group(1).strip() if match else None
        steam = STEAM_ID.search(value("steamid64") or "")
        return blacklist_record(
            message, steam_id64=steam.group(0) if steam else None, in_game_name=(value("username") or value("name") or None),
            reason=value("reason") or "No reason recorded",
        )
    return None


async def post_announcement_to_channel(guild: discord.Guild, actor: discord.Member, payload: dict) -> dict:
    """Post an announcement in its channel, or edit the messages posted for it before."""
    from backend.app.channels import CHANNEL_SETTINGS, mention_line, split_message
    key = payload["channel_key"]
    label = next((c["label"] for c in CHANNEL_SETTINGS if c["key"] == key), key)
    channel_id = getattr(config, key, None)
    if not channel_id:
        raise RuntimeError(f"No Discord channel is set for {label} (Settings → Discord channels)")
    item = await bot_sync.announcement_for_post(payload["announcement_id"])
    if not item:
        raise RuntimeError("The announcement no longer exists")
    channel = await get_messageable_channel(guild, channel_id)
    text = item["body"] if item["kind"] == "meeting" else f"**{item['title']}**\n\n{item['body']}"
    # Who the staff member chose to ping goes on the first line. Discord only notifies on the first post,
    # so editing an announcement later updates the text without pinging everyone again.
    chosen = item.get("mentions") or {}
    pings = mention_line(chosen)
    if pings:
        text = f"{pings}\n{text}"
    chunks = split_message(text)
    typed = payload.get("ping", True)  # also notify @mentions typed in the text itself
    mentions = discord.AllowedMentions(
        everyone=bool(chosen.get("everyone") or chosen.get("here")),
        roles=True if typed else [discord.Object(int(r)) for r in chosen.get("roles") or []],
        users=True if typed else [discord.Object(int(u)) for u in chosen.get("users") or []],
    )
    previous = item["posts"].get(key) if isinstance(item["posts"].get(key), dict) else None
    old_ids = [int(m) for m in previous["message_ids"]] if previous and previous.get("channel_id") == str(channel_id) else []
    ids, edited = [], False
    for index, chunk in enumerate(chunks):
        if index < len(old_ids):
            try:
                message = await channel.fetch_message(old_ids[index])
                await message.edit(content=chunk, allowed_mentions=mentions)
                ids.append(message.id); edited = True
                continue
            except discord.NotFound:
                pass  # deleted by hand: post a fresh one
        message = await channel.send(chunk, allowed_mentions=mentions)
        ids.append(message.id)
    for stale in old_ids[len(chunks):]:
        try:
            await (await channel.fetch_message(stale)).delete()
        except discord.HTTPException:
            pass
    await bot_sync.save_announcement_post(item["id"], key, channel_id, ids, edited, actor.id, label)
    return {"channel": label, "channel_name": getattr(channel, "name", None), "edited": edited, "messages": len(ids)}


async def sync_blacklist_from_channel(guild: discord.Guild, actor: discord.Member) -> dict:
    if not config.blacklist_channel_id:
        raise RuntimeError("BLACKLIST_CHANNEL_ID is not configured")
    channel = await get_messageable_channel(guild, config.blacklist_channel_id)
    records = []
    async for message in channel.history(limit=None, oldest_first=True):  # oldest first so new IDs follow post order
        record = parse_blacklist_message(message)
        if record:
            records.append(record)
    return await bot_sync.import_blacklists(records, actor.id)


@tasks.loop(seconds=5)
async def process_platform_actions() -> None:
    """Execute dashboard requests after re-checking live Discord hierarchy."""
    if not bot_sync or not config.guild_id:
        return
    guild = bot.get_guild(config.guild_id)
    if guild is None:
        return
    for action in await bot_sync.pending_actions():
        try:
            actor = guild.get_member(action["actor_id"])
            if not actor:
                raise RuntimeError("Requesting staff member is no longer in the guild")
            if action["action"] == "blacklist":
                payload = action["payload"]
                if not config.blacklist_channel_id:
                    raise RuntimeError("BLACKLIST_CHANNEL_ID is not configured")
                player = await fetch_steam_player(payload["steam_id64"])
                blacklist_id = await bot_sync.allocate_blacklist_id()
                embed = build_blacklist_embed(blacklist_id, player, payload.get("in_game_name"), payload["reason"], actor)
                channel = await get_messageable_channel(guild, config.blacklist_channel_id)
                message = await channel.send(embed=embed)
                await bot_sync.record_blacklist(blacklist_id, payload["steam_id64"], payload.get("in_game_name"), payload["reason"], actor.id, {"persona_name":player.persona_name,"profile_url":player.profile_url,"avatar_url":player.avatar_url}, config.blacklist_channel_id, message.id)
                await bot_sync.finish_action(action["id"])
                continue
            if action["action"] == "announcement_post":
                result = await post_announcement_to_channel(guild, actor, action["payload"])
                await bot_sync.finish_action(action["id"], result=result)
                continue
            if action["action"] == "blacklist_sync":
                result = await sync_blacklist_from_channel(guild, actor)
                await bot_sync.finish_action(action["id"], result=result)
                continue
            if action["action"] in {"blacklist_edit", "blacklist_remove"}:
                await handle_blacklist_action(guild, actor, action)
                await bot_sync.finish_action(action["id"])
                continue
            if action["action"] in {"loa_create", "loa_edit", "loa_remove"}:
                await handle_loa_action(guild, actor, action)
                await bot_sync.finish_action(action["id"])
                continue
            if action["action"] in {"temp_party_grant", "temp_party_revoke"}:
                await handle_temp_party_action(guild, actor, action)
                await bot_sync.finish_action(action["id"])
                continue
            if action["action"] == "meeting_test_dm":
                from backend.app import meetings
                payload = action["payload"]
                found = {int(u): guild.get_member(int(u)) for u in payload.get("user_ids", [])}
                for rid in payload.get("role_ids", []):
                    role = guild.get_role(int(rid))
                    found.update({m.id: m for m in role.members} if role else {})
                cfg = await bot_sync.meeting_config()
                text = "TEST: " + meeting_reminder_text(meetings.next_meeting(cfg=cfg), minutes=meetings.resolve(cfg)[3])
                sent, failed = await dm_all([m for m in found.values() if m and not m.bot], text)
                await bot_sync.finish_action(action["id"], result={"sent": sent, "failed": failed})
                continue
            if action["action"] == "meeting_skip_dm":
                # Staff ticked "DM everyone" when skipping a meeting; same audience as the reminders.
                role = guild.get_role(config.meeting_reminder_role_id) if config.meeting_reminder_role_id else None
                if role is None:
                    raise RuntimeError("Meeting reminder role not found")
                unix = int(datetime.fromisoformat(action["payload"]["meeting"]).timestamp())
                text = f"🔥 **Meeting skipped**\nThe meeting that was planned for <t:{unix}:F> will not take place. See you at the next one!"
                sent, failed = await dm_all([m for m in role.members if not m.bot], text)
                await bot_sync.finish_action(action["id"], result={"sent": sent, "failed": failed})
                continue
            if action["action"] == "base_update":
                await handle_base_update(guild, actor, action)
                await bot_sync.finish_action(action["id"])
                continue
            if action["action"] == "ticket_post_panel":
                if not discord_tickets_bot:
                    raise RuntimeError("Discord ticket module is not available")
                ch_raw = (action.get("payload") or {}).get("channel_id")
                target_ch_id = int(ch_raw) if ch_raw and str(ch_raw).isdigit() else None
                ch, msg = await discord_tickets_bot.post_ticket_panel_to_channel(guild, target_ch_id)
                await bot_sync.finish_action(action["id"], result={"channel_id": str(ch.id), "message_id": str(msg.id)})
                continue
            target = guild.get_member(action["target_id"]) if action["target_id"] else None
            if action["action"] not in {"promote", "demote"} or not target:
                raise RuntimeError("Unsupported action or member is no longer in the guild")
            role = guild.get_role(int(action["payload"]["new_rank_role_id"]))
            if not role or role >= actor.top_role or target.top_role >= actor.top_role:
                raise RuntimeError("Discord role hierarchy prevents this action")
            # Replace configured rank roles only; other Discord roles are retained.
            from backend.app.db import SessionLocal
            from backend.app.models import Rank
            from sqlalchemy import select
            async with SessionLocal() as db:
                ranks = (await db.scalars(select(Rank).where(Rank.active.is_(True)))).all()
            rank_roles = {rank.discord_role_id for rank in ranks}
            old_roles = [candidate for candidate in target.roles if candidate.id in rank_roles]
            # Discord only lets the bot manage roles below its own highest role (even with Administrator).
            # Say which role is in the way instead of surfacing a bare "403 Missing Permissions".
            blocked = [candidate for candidate in [*old_roles, role] if candidate >= guild.me.top_role]
            if blocked:
                raise RuntimeError(
                    f"The bot's highest role ({guild.me.top_role.name}) must be above {', '.join(r.name for r in blocked)}. "
                    "Move the bot's role higher in Server Settings → Roles."
                )
            await target.remove_roles(*old_roles, reason=action["payload"]["reason"])
            await target.add_roles(role, reason=action["payload"]["reason"])
            await sync_member_to_platform(target)
            await bot_sync.log(action["action"], actor.id, target.id, action["payload"]["reason"], {"roles":[r.id for r in old_roles]}, {"role":role.id})
            await bot_sync.finish_action(action["id"])
        except Exception as exc:
            logger.exception("Platform action %s failed", action["id"])
            await bot_sync.finish_action(action["id"], str(exc)[:1000])


@process_platform_actions.before_loop
async def before_process_platform_actions() -> None:
    await bot.wait_until_ready()


async def audit_member_label(guild: discord.Guild, member_id: int | None) -> str:
    if not member_id:
        return "System"
    member = guild.get_member(member_id)
    if member is None:
        try:
            member = await guild.fetch_member(member_id)
        except (discord.NotFound, discord.Forbidden, discord.HTTPException):
            return f"Unknown Discord member (`{member_id}`)"
    return f"{member.mention}\n`{member.display_name}` · `{member.id}`"


def audit_channel_for(action: str) -> int:
    if action == "mutiny_staff_entry":
        return config.mutiny_staff_login_channel_id
    if action == "mutiny_command_copied":
        return config.mutiny_command_copy_channel_id
    if action in {"staff_login", "member_login", "member_loa_request"}:
        return config.member_login_log_channel_id
    if action.startswith("ticket_"):
        return config.ticket_log_channel_id
    if action == "steam_linked":
        return config.steam_link_log_channel_id
    if action in {"steam_unlinked", "steam_unlinked_by_staff"}:
        return config.steam_unlink_log_channel_id
    if action.startswith("blacklist_remove") or action == "blacklist_removed":
        return config.blacklist_removal_log_channel_id
    if action.startswith("temp_party"):
        return config.temp_party_log_channel_id or config.audit_log_channel_id
    if action.startswith("loa_"):
        return config.loa_action_log_channel_id
    if action.startswith("base_"):
        return config.base_change_log_channel_id
    if action == "channel_purged":
        return config.purge_log_channel_id
    return config.audit_log_channel_id


TICKET_CATEGORY_LABELS = {
    "report_player": "🚨 Player report", "report_officer": "🛡️ Officer report", "anonymous": "🕵️ Anonymous feedback",
    "general_ticket": "💬 General support", "suggestion": "💡 Suggestion", "custom_request": "📋 Custom request",
}


async def ticket_created_embed(guild: discord.Guild, event: dict) -> discord.Embed:
    """Notification for a new member ticket, posted in the ticket channel."""
    info = event["new"] or {}
    anonymous = bool(info.get("is_anonymous"))
    embed = discord.Embed(
        title=f"New ticket #{info.get('ticket_id', '?')}",
        description=f"**{info.get('title') or 'Untitled ticket'}**",
        color=PHOENIX_COLOR,
        timestamp=datetime.now(timezone.utc),
    )
    embed.add_field(name="Category", value=TICKET_CATEGORY_LABELS.get(info.get("category"), str(info.get("category") or "Unknown")), inline=True)
    # Anonymous tickets never reveal the author, not even to staff in Discord.
    embed.add_field(name="Submitted by", value="Anonymous member" if anonymous else await audit_member_label(guild, event["actor_id"]), inline=True)
    public_url = os.getenv("PUBLIC_APP_URL", "").rstrip("/")
    if public_url:
        embed.add_field(name="Open", value=f"[View in the Command Center]({public_url}/command-center/tickets)", inline=False)
    embed.set_footer(text=f"Audit ID: {event['reference']}")
    return embed


AUDIT_COLORS = {
    "rank": discord.Color.gold(), "blacklist": BLACKLIST_COLOR, "loa": LOA_COLOR, "base": PHOENIX_COLOR, "member": discord.Color.dark_teal(),
    "ticket": discord.Color.purple(), "announcement": PHOENIX_COLOR, "meeting": discord.Color.teal(), "system": discord.Color.dark_grey(),
    "failed": BLACKLIST_COLOR,
}


async def readable_audit_embed(guild: discord.Guild, event: dict) -> discord.Embed:
    """Short audit card: what happened, who, to whom, why, and only the values that changed."""
    from backend.app.audit_format import describe
    info = describe(event)
    embed = discord.Embed(title=info["title"], color=AUDIT_COLORS.get(info["category"], PHOENIX_COLOR), timestamp=datetime.now(timezone.utc))
    if info["reason"]:
        embed.description = f"> {info['reason'][:300]}"
    if event["actor_id"]:
        embed.add_field(name="By", value=f"<@{event['actor_id']}>", inline=True)
    if event["target_id"] and event["target_id"] != event["actor_id"]:
        embed.add_field(name="Member", value=f"<@{event['target_id']}>", inline=True)
    if event["action"] == "channel_purged" and event["new"]:
        embed.add_field(name="Channel", value=f"<#{event['new'].get('channel_id')}>", inline=True)
    if info["lines"]:
        text = "\n".join(info["lines"])
        embed.add_field(name="Details", value=text if len(text) <= 1024 else text[:1020] + "…", inline=False)
    embed.set_footer(text=event["reference"] + (f" · attempt {event['attempts']}" if event["attempts"] > 1 else ""))
    return embed


async def steam_log_embed(guild: discord.Guild, event: dict) -> discord.Embed:
    """Log card for Steam accounts linked by a member, or unlinked by the member or by staff."""
    old, new = event["old"] or {}, event["new"] or {}
    linked = event["action"] == "steam_linked"
    by_staff = event["action"] == "steam_unlinked_by_staff"
    steam_id = (new if linked else old).get("steam_id64")
    profile = (new if linked else old).get("profile_url") or (f"https://steamcommunity.com/profiles/{steam_id}" if steam_id else None)
    embed = discord.Embed(
        title="🔗 Steam account linked" if linked else ("⛔ Steam account unlinked by staff" if by_staff else "🔓 Steam account unlinked"),
        color=PHOENIX_COLOR if linked else (BLACKLIST_COLOR if by_staff else discord.Color.dark_grey()),
        timestamp=datetime.now(timezone.utc),
    )
    embed.add_field(name="Member", value=await audit_member_label(guild, event["target_id"]), inline=True)
    if by_staff:
        embed.add_field(name="Unlinked by", value=await audit_member_label(guild, event["actor_id"]), inline=True)
    embed.add_field(name="SteamID64", value=f"`{steam_id}`" if steam_id else "Unknown", inline=False)
    persona = (new if linked else old).get("persona_name")
    if persona:
        embed.add_field(name="Steam name", value=persona, inline=True)
    if profile:
        embed.add_field(name="Steam profile", value=f"[Open profile]({profile})", inline=True)
    if linked and old.get("steam_id64"):
        embed.add_field(name="Replaced", value=f"`{old['steam_id64']}`", inline=True)
    if not linked and old.get("linked_at"):
        embed.add_field(name="Linked since", value=f"<t:{int(datetime.fromisoformat(old['linked_at']).timestamp())}:f>", inline=True)
    if new.get("blacklisted"):
        embed.add_field(name="⚠️ Blacklisted", value=f"This Steam account matches active blacklist **{new.get('blacklist_id')}**" + (f"\n> {new['blacklist_reason'][:300]}" if new.get("blacklist_reason") else ""), inline=False)
    if by_staff:
        embed.add_field(name="Reason", value=(event["reason"] or "No reason recorded")[:1024], inline=False)
    if linked and new.get("avatar_url"):
        embed.set_thumbnail(url=new["avatar_url"])
    embed.set_footer(text=f"Audit ID: {event['reference']}")
    return embed


async def mutiny_entry_embed(guild: discord.Guild, event: dict) -> discord.Embed:
    """Detailed log card posted to channel 1559063076098285578 whenever someone enters the Mutiny Staff Hub."""
    info = event["new"] or {}
    discord_id = info.get("discord_id") or event.get("actor_id")
    display_name = info.get("display_name") or "Unknown"
    username = info.get("username") or "unknown"
    rank_name = info.get("rank_name") or "Mutiny Staff"
    rank_level = info.get("rank_level") or 1
    can_ban = "Yes" if info.get("can_ban") else "No"
    can_train = "Yes" if info.get("can_train") else "No"
    role_ids = info.get("mutiny_role_ids") or []
    role_mentions = " ".join(f"<@&{rid}>" for rid in role_ids if str(rid).isdigit()) or "None"
    steam_id64 = info.get("steam_id64")
    steam_name = info.get("steam_name")
    steam_profile = info.get("steam_profile_url") or (f"https://steamcommunity.com/profiles/{steam_id64}" if steam_id64 else None)
    game_name = info.get("game_name")
    page = info.get("page") or "/mutiny"

    embed = discord.Embed(
        title="🛡️ Mutiny Staff Hub — Staff Member Entered",
        description=f"<@{discord_id}> accessed **`{page}`**",
        color=PHOENIX_COLOR,
        timestamp=datetime.now(timezone.utc),
    )
    embed.add_field(
        name="👤 Discord Identity",
        value=f"<@{discord_id}>\n**Name:** `{display_name}` (`@{username}`)\n**Discord ID:** `{discord_id}`",
        inline=True,
    )
    embed.add_field(
        name="🎖️ Synced Staff Rank",
        value=f"**{rank_name}** (Level {rank_level})\n**Can Ban:** `{can_ban}` · **Can Train:** `{can_train}`",
        inline=True,
    )
    embed.add_field(
        name="🎭 Synced Mutiny Roles",
        value=role_mentions[:1024],
        inline=False,
    )
    if steam_id64:
        steam_lines = f"**SteamID64:** `{steam_id64}`"
        if steam_name:
            steam_lines += f"\n**Steam Name:** `{steam_name}`"
        if steam_profile:
            steam_lines += f"\n[Open Steam Profile]({steam_profile})"
        embed.add_field(name="🎮 Linked Steam Account", value=steam_lines, inline=True)
    else:
        embed.add_field(name="🎮 Linked Steam Account", value="Not linked", inline=True)

    if game_name:
        embed.add_field(name="🕹️ In-Game Name", value=f"`{game_name}`", inline=True)

    if info.get("avatar_url"):
        embed.set_thumbnail(url=info["avatar_url"])
    embed.set_footer(text=f"Audit ID: {event['reference']}")
    return embed


async def mutiny_command_copy_embed(guild: discord.Guild, event: dict) -> discord.Embed:
    """Detailed log card posted to channel 1559063203810508931 whenever a staff member copies a command in the Mutiny Staff Hub."""
    info = event["new"] or {}
    discord_id = info.get("discord_id") or event.get("actor_id")
    display_name = info.get("display_name") or "Unknown"
    rank_name = info.get("rank_name") or "Mutiny Staff"
    steam_id64 = info.get("steam_id64")
    cmd = (info.get("command") or "").strip()
    label_text = (info.get("label") or "Command").strip()
    ctx = info.get("context") or {}

    embed = discord.Embed(
        title=f"📋 Mutiny Command Copied — {label_text[:180]}",
        description=f"```\n{cmd[:1800]}\n```" if cmd else "*Empty command*",
        color=discord.Color.orange(),
        timestamp=datetime.now(timezone.utc),
    )
    staff_val = f"<@{discord_id}>\n`{display_name}` · **{rank_name}**\nDiscord ID: `{discord_id}`"
    if steam_id64:
        staff_val += f"\nSteamID64: `{steam_id64}`"
    embed.add_field(name="🛡️ Copied By", value=staff_val, inline=True)

    if isinstance(ctx, dict) and ctx:
        ctx_lines = []
        if ctx.get("target_name"):
            ctx_lines.append(f"**Target Player:** `{ctx['target_name']}`")
        if ctx.get("target_steam"):
            ctx_lines.append(f"**Target SteamID:** `{ctx['target_steam']}`")
        if ctx.get("rule"):
            ctx_lines.append(f"**Rule / Offence:** `{ctx['rule']}`")
        if ctx.get("punishment"):
            ctx_lines.append(f"**Punishment:** `{ctx['punishment']}`")
        if ctx.get("page"):
            ctx_lines.append(f"**Tab:** `{ctx['page']}`")
        if ctx_lines:
            embed.add_field(name="🎯 Context", value="\n".join(ctx_lines)[:1024], inline=True)

    embed.set_footer(text=f"Audit ID: {event['reference']}")
    return embed


async def dm_steam_linked(guild: discord.Guild, event: dict) -> None:
    """Confirm the link to the member by DM; closed DMs are fine."""
    new = event["new"] or {}
    member = guild.get_member(event["target_id"] or 0)
    if member is None:
        return
    persona = f" (**{new['persona_name']}**)" if new.get("persona_name") else ""
    try:
        await member.send(f"✅ You've successfully linked your SteamID `{new.get('steam_id64')}`{persona} to your Phoenix Order profile.\nIf this wasn't you, tell a staff member.")
    except (discord.Forbidden, discord.HTTPException):
        logger.info("Could not DM %s about their Steam link (DMs closed)", member.id)


@tasks.loop(seconds=8)
async def deliver_audit_logs() -> None:
    """Deliver database-backed audit events slowly enough to avoid channel spam."""
    if not bot_sync or not config.guild_id:
        return
    guild = bot.get_guild(config.guild_id)
    if guild is None:
        return
    for event in await bot_sync.pending_audits():
        try:
            channel_id = audit_channel_for(event["action"])
            channel = await get_messageable_channel(guild, channel_id)
            if event["action"] == "mutiny_staff_entry":
                message = await channel.send(embed=await mutiny_entry_embed(guild, event))
                await bot_sync.finish_audit(event["id"], message.id)
                continue
            if event["action"] == "mutiny_command_copied":
                message = await channel.send(embed=await mutiny_command_copy_embed(guild, event))
                await bot_sync.finish_audit(event["id"], message.id)
                continue
            if event["action"] == "ticket_created":
                message = await channel.send(embed=await ticket_created_embed(guild, event))
                await bot_sync.finish_audit(event["id"], message.id)
                continue
            if event["action"] in {"steam_linked", "steam_unlinked", "steam_unlinked_by_staff"}:
                message = await channel.send(embed=await steam_log_embed(guild, event))
                await bot_sync.finish_audit(event["id"], message.id)
                if event["action"] == "steam_linked" and event["attempts"] == 1:
                    await dm_steam_linked(guild, event)
                continue
            message = await channel.send(embed=await readable_audit_embed(guild, event))
            await bot_sync.finish_audit(event["id"], message.id)
        except Exception as exc:
            logger.exception("Failed to deliver audit event %s to channel %s", event["id"], audit_channel_for(event["action"]))
            await bot_sync.finish_audit(event["id"], error=str(exc)[:1000])


@deliver_audit_logs.before_loop
async def before_deliver_audit_logs() -> None:
    await bot.wait_until_ready()


GAME_ALERT_STYLE = {
    "scanner": (discord.Color.from_rgb(95, 212, 208), "📡 Scanner tripped"),
    "territory": (discord.Color.from_rgb(229, 72, 77), "🚨 Territory under attack"),
    "turfwar": (discord.Color.from_rgb(255, 122, 26), "⚔️ Turf war started"),
    "payout": (discord.Color.from_rgb(245, 183, 62), "💰 Payout recorded"),
    "raid": (discord.Color.from_rgb(229, 72, 77), "🚨 RAID — the base is under attack"),
}
# Alerts that need defenders now: the post pings the Defender role.
GAME_ALERT_PINGS = {"scanner", "raid"}


def plain(text: object) -> str:
    """In-game names are chosen by players: show them literally, so a name like "[free skins](https://…)"
    can't become a link and "**" or "<@&…>" can't change the card."""
    return re.sub(r"([\\*_~|`>\[\]()<#:-])", r"\\\1", str(text))


def game_alert_embed(alert: dict) -> discord.Embed:
    """Card for an alert members reported from their game console (Member Panel → Game Alerts)."""
    info = {key: plain(value) if isinstance(value, str) else value for key, value in alert["details"].items()}
    color, title = GAME_ALERT_STYLE[alert["kind"]]
    embed = discord.Embed(title=title, color=color, timestamp=alert["created_at"])
    if alert["kind"] == "scanner":
        embed.description = f"**Scanner {info['num']}** was tripped by **{info['who']}**" + (f" ({info['job']})" if info.get("job") else "")
    elif alert["kind"] == "territory":
        embed.description = f"**{info['name']}** is being captured!"
    elif alert["kind"] == "turfwar":
        embed.title = f"{title}: {alert['details']['name']}"[:256]  # titles don't render markdown
        embed.description = f"A turf war started for **{info['name']}**. Get to the zone!"
    elif alert["kind"] == "raid":
        embed.description = (f"**{info['killer']}** tripped the base scanner and killed **{info['victim']}**"
                             + (f" ({info['weapon']})" if info.get("weapon") else "") + ". Get to the base!")
    else:
        embed.add_field(name="👤 Player", value=info["name"][:1024], inline=True)
        embed.add_field(name="💵 Payout", value=f"${info['amount']:,}" + (" (tip jar)" if info.get("tip") else ""), inline=True)
        embed.add_field(name="🏦 Tax", value=f"{info.get('tax', 0):g}%", inline=True)
        if alert["kind"] == "payout":
            embed.add_field(name="Status", value={"partial": "PARTIAL", "iou": "IOU (not paid yet)"}.get(info.get("status"), "PAID"), inline=True)
    reporters = alert["reporters"]
    embed.add_field(name="Paid by" if alert["kind"] == "payout" else "Reported by",
                    value=f"<@{reporters[0]}>" + (f" and {len(reporters) - 1} more" if len(reporters) > 1 else ""), inline=False)
    embed.set_footer(text="Phoenix Order · Game Alerts")
    return embed


def group_game_alerts(alerts: list[dict], channel_for) -> list[tuple]:
    """One message per channel and minute: [(channel_id, [alert, ...]), ...], at most 10 embeds (Discord's cap) each."""
    groups: dict[tuple, list[dict]] = {}
    for alert in alerts:
        groups.setdefault((channel_for(alert["kind"]), alert["created_at"].replace(second=0, microsecond=0)), []).append(alert)
    return [(key[0], items[i:i + 10]) for key, items in groups.items() for i in range(0, len(items), 10)]


@tasks.loop(seconds=2)
async def deliver_game_alerts() -> None:
    """Post member-reported game alerts; the API already merged duplicates, so each event posts once."""
    if not bot_sync or not config.guild_id:
        return
    guild = bot.get_guild(config.guild_id)
    if guild is None:
        return
    from backend.app.game_alerts import CHANNEL_FIELDS
    for channel_id, group in group_game_alerts(await bot_sync.pending_game_alerts(), lambda kind: getattr(config, CHANNEL_FIELDS[kind])):
        try:
            if not channel_id:
                raise RuntimeError(f"No Discord channel is set for {group[0]['kind']} alerts (Command Center → Settings)")
            channel = await get_messageable_channel(guild, channel_id)
            role = config.defender_role_id if any(a["kind"] in GAME_ALERT_PINGS for a in group) else None
            message = await channel.send(
                content=f"<@&{role}>" if role else None,
                embeds=[game_alert_embed(a) for a in group],
                allowed_mentions=discord.AllowedMentions(everyone=False, users=False, roles=[discord.Object(role)] if role else False),
            )
            for alert in group:
                await bot_sync.finish_game_alert(alert["id"], channel_id, message.id)
        except Exception as exc:
            logger.exception("Failed to post game alerts %s", [a["id"] for a in group])
            for alert in group:
                await bot_sync.finish_game_alert(alert["id"], error=str(exc)[:1000])
    await deliver_payout_reports(guild)


async def write_payout_report(channel, r: dict) -> int:
    """Edit the round's report message in place; a deleted message (404) or a second failed edit posts a new one.
    Returns the id of the message that now holds the report."""
    from backend.app.game_alerts import payout_report
    text = payout_report(r["entries"], r["closed"], r["member_id"])
    none = discord.AllowedMentions.none()
    if r["message_id"]:
        part = discord.PartialMessage(channel=channel, id=r["message_id"])
        for attempt in range(2):
            try:
                await part.edit(content=text, allowed_mentions=none)
                return r["message_id"]
            except discord.NotFound:
                break
            except discord.HTTPException:
                if attempt: logger.exception("Payout report edit failed twice, posting a new message")
    return (await channel.send(content=text, allowed_mentions=none)).id


async def deliver_payout_reports(guild: discord.Guild) -> None:
    for r in await bot_sync.claim_payout_reports():  # one at a time: the loop never overlaps itself, so edits of a round are ordered
        try:
            if not config.payout_alert_channel_id:
                raise RuntimeError("No Discord channel is set for payout alerts (Command Center → Settings)")
            channel = await get_messageable_channel(guild, config.payout_alert_channel_id)
            message_id = await write_payout_report(channel, r)
            if message_id != r["message_id"]:
                await bot_sync.set_payout_report_message(r["id"], message_id)
        except Exception:
            logger.exception("Failed to write payout report for round %s", r["id"])
            try: await bot_sync.reflag_payout_report(r["id"])
            except Exception: logger.exception("Could not re-flag payout report for round %s", r["id"])


@deliver_game_alerts.before_loop
async def before_deliver_game_alerts() -> None:
    await bot.wait_until_ready()


# Channel IDs from the code / .env are the defaults; Command Center → Settings can override them.
CHANNEL_DEFAULTS = {field: getattr(config, field) for field in BotConfig.__dataclass_fields__ if field.endswith("_channel_id")}


def apply_channel_overrides(overrides: dict) -> None:
    for field, default in CHANNEL_DEFAULTS.items():
        value = overrides.get(field)
        resolved = int(value) if value and str(value).isascii() and str(value).isdigit() else default  # "²" passes isdigit() but not int()
        if getattr(config, field) != resolved:
            logger.info("Channel %s is now %s (%s)", field, resolved, "website setting" if resolved != default else "default")
        object.__setattr__(config, field, resolved)  # BotConfig is frozen; channels are the one part the website may change


async def publish_channels() -> None:
    if bot_sync and config.guild_id:
        try:
            await bot_sync.publish_channel_state(CHANNEL_DEFAULTS, bot.get_guild(config.guild_id))
        except Exception:
            logger.exception("Could not publish the channel list to the website")


@tasks.loop(minutes=1)
async def refresh_channel_settings() -> None:
    if not bot_sync:
        return
    try:
        apply_channel_overrides(await bot_sync.channel_overrides())
    except Exception:
        logger.exception("Could not load channel settings from the website")


@refresh_channel_settings.before_loop
async def before_refresh_channel_settings() -> None:
    await bot.wait_until_ready()


@tasks.loop(minutes=1)
async def send_meeting_reminders() -> None:
    """DM everyone with the reminder role once, an hour before the weekly meeting."""
    if not bot_sync or not config.guild_id or not config.meeting_reminder_role_id:
        return
    if os.getenv("MEETING_REMINDERS", "on").strip().lower() in {"off", "false", "0", "no"}:
        return  # e.g. a local test bot in the real server must not DM everyone
    from backend.app import meetings
    cfg = await bot_sync.meeting_config()
    if cfg.get("dm_reminders") is False:
        return  # staff turned reminder DMs off (weekly and custom meetings)
    guild = bot.get_guild(config.guild_id)
    role = guild.get_role(config.meeting_reminder_role_id) if guild else None
    if role is None:
        logger.warning("Meeting reminder role %s not found", config.meeting_reminder_role_id)
        return
    start = meetings.reminder_due(cfg=cfg)
    if start is not None and await bot_sync.claim_meeting_reminder(start.date().isoformat()):  # else outside window / already sent (survives restarts)
        sent, failed = await dm_all([m for m in role.members if not m.bot], meeting_reminder_text(start, minutes=meetings.resolve(cfg)[3]))
        logger.info("Meeting reminder for %s: %s sent, %s could not be DMed", start.date(), sent, failed)
        await bot_sync.log("meeting_reminder_sent", None, None, f"Meeting reminder DMs: {sent} sent, {failed} could not be delivered (DMs closed)", new={"meeting": start.isoformat(), "role_id": role.id, "sent": sent, "failed": failed})
    minutes = meetings.resolve(cfg)[3]
    custom = await bot_sync.claim_custom_meeting_reminders(discord.utils.utcnow(), minutes)
    staff = await bot_sync.staff_role_ids() if any(m["audience"] == "officers" for m in custom) else set()
    for m in custom:
        members = [x for x in role.members if not x.bot and (m["audience"] == "everyone" or {r.id for r in x.roles} & staff)]
        sent, failed = await dm_all(members, meeting_reminder_text(m["scheduled_at"], m["title"], minutes))
        logger.info("Custom meeting %s reminder: %s sent, %s could not be DMed", m["id"], sent, failed)
        await bot_sync.log("meeting_reminder_sent", None, None, f"Custom meeting '{m['title']}' reminder DMs: {sent} sent, {failed} could not be delivered (DMs closed)", new={"custom_meeting_id": m["id"], "audience": m["audience"], "sent": sent, "failed": failed})


def meeting_reminder_text(start, title=None, minutes=None) -> str:
    """DM body for a meeting reminder; title=None = the weekly meeting."""
    if minutes is None:
        minutes = max(1, round((start - discord.utils.utcnow()).total_seconds() / 60))
    public_url = os.getenv("PUBLIC_APP_URL", "").rstrip("/")
    unix = int(start.timestamp())
    return (
        f"🔥 **{title or 'Phoenix Order meeting'} in {minutes} min**\n"
        f"The {'meeting' if title else 'weekly meeting'} starts <t:{unix}:t> (<t:{unix}:R>).\n"
        + (f"Not filled in your meeting form yet? Do it here: {public_url}/member/meeting-form\n" if public_url and not title else "")
        + "See you there!"
    )


async def dm_all(members, text: str) -> tuple[int, int]:
    sent = failed = 0
    for member in members:
        try:
            await member.send(text)
            sent += 1
        except (discord.Forbidden, discord.HTTPException):
            failed += 1  # DMs closed or blocked
        await asyncio.sleep(1.2)  # stay well under Discord's DM rate limits
    return sent, failed


@send_meeting_reminders.before_loop
async def before_send_meeting_reminders() -> None:
    await bot.wait_until_ready()


@tasks.loop(hours=1)
async def expire_loa_roles() -> None:
    if bot_sync:
        # Without this the website keeps showing the member on LOA and refuses new LOA requests.
        try:
            await bot_sync.end_expired_loas()
        except Exception:
            logger.exception("Could not close expired LOA records")
    state = load_loa_state()
    if not state or not config.loa_role_id:
        return

    now = datetime.now(LOCAL_TZ)
    updated_state = dict(state)

    for key, expires_at_value in state.items():
        try:
            guild_id_text, member_id_text = key.split(":", 1)
            expires_at = datetime.fromisoformat(expires_at_value)
        except ValueError:
            updated_state.pop(key, None)
            continue

        if expires_at > now:
            continue

        guild = bot.get_guild(int(guild_id_text))
        if guild is None:
            continue

        role = guild.get_role(config.loa_role_id)
        member = guild.get_member(int(member_id_text))
        if role and member and role in member.roles:
            try:
                await member.remove_roles(role, reason="Phoenix Order LOA expired")
            except discord.HTTPException:
                logger.exception("Failed to remove expired LOA role from %s", member.id)
                continue

        updated_state.pop(key, None)

    if updated_state != state:
        save_loa_state(updated_state)


@expire_loa_roles.before_loop
async def before_expire_loa_roles() -> None:
    await bot.wait_until_ready()


@tasks.loop(minutes=1)
async def expire_temp_party_roles() -> None:
    if not bot_sync or not config.temp_party_role_id:
        return
    guild = bot.get_guild(config.guild_id) if config.guild_id else None
    if not guild:
        return
    role = guild.get_role(config.temp_party_role_id)
    for grant in await bot_sync.expired_temp_party():
        try:
            member = guild.get_member(grant["member_id"]) if guild else None
            if member and role and role in member.roles:
                await member.remove_roles(role, reason="Phoenix Order temp party expired")
            await bot_sync.end_temp_party(grant["id"], None, "Temp party membership expired")
        except Exception:
            logger.exception("Could not expire temp party grant %s", grant["id"])  # retried next minute


@expire_temp_party_roles.before_loop
async def before_expire_temp_party_roles() -> None:
    await bot.wait_until_ready()


@tasks.loop(seconds=15)
async def process_ticket_closures() -> None:
    if not bot_sync or not discord_tickets_bot or not config.guild_id:
        return
    guild = bot.get_guild(config.guild_id)
    if guild is None:
        return
    try:
        await discord_tickets_bot.process_due_ticket_closures(guild)
    except Exception:
        logger.exception("Could not process pending Discord ticket closures")


@process_ticket_closures.before_loop
async def before_process_ticket_closures() -> None:
    await bot.wait_until_ready()


changelog_announced = False


async def announce_changelog() -> None:
    """Once per start: post release notes not yet in Discord. Never blocks startup."""
    global changelog_announced
    if changelog_announced or not bot_sync or not config.guild_id:
        return
    changelog_announced = True
    try:
        from backend.app import changelog
        apply_channel_overrides(await bot_sync.channel_overrides())  # the website's channel choice, not only the .env default
        channel_id = config.changelog_channel_id or config.officer_announcement_channel_id
        channel = await get_messageable_channel(bot.get_guild(config.guild_id), channel_id) if channel_id else None
        await changelog.announce(channel.send if channel else None, channel_id)
    except Exception:
        logger.exception("Could not post the changelog")


@bot.event
async def on_ready() -> None:
    global loa_view_registered, ticket_views_registered
    logger.info("Logged in as %s", bot.user)
    if not loa_view_registered:
        bot.add_view(LOARequestView())
        loa_view_registered = True
    if not ticket_views_registered and discord_tickets_bot is not None:
        try:
            t_cfg = await bot_sync.get_ticket_settings() if bot_sync else None
            bot.add_view(discord_tickets_bot.TicketPanelView(t_cfg))
            bot.add_view(discord_tickets_bot.TicketControlView())
            bot.add_view(discord_tickets_bot.TicketClosePendingView())
            ticket_views_registered = True
        except Exception:
            logger.exception("Could not register persistent Discord ticket views")
    if not expire_loa_roles.is_running():
        expire_loa_roles.start()
    if not expire_temp_party_roles.is_running():
        expire_temp_party_roles.start()
    if not process_ticket_closures.is_running():
        process_ticket_closures.start()
    if not process_platform_actions.is_running():
        process_platform_actions.start()
    if not deliver_audit_logs.is_running():
        deliver_audit_logs.start()
    if not deliver_game_alerts.is_running():
        deliver_game_alerts.start()
    if not send_meeting_reminders.is_running():
        send_meeting_reminders.start()
    if not refresh_channel_settings.is_running():
        refresh_channel_settings.start()
    await publish_channels()
    await announce_changelog()

    if config.guild_id:
        live_guild = bot.get_guild(config.guild_id)
        if live_guild:
            if bot_sync:
                await bot_sync.sync_roles(live_guild)
                await bot_sync.sync_voice_channels(live_guild)
            for member in live_guild.members:
                await sync_member_to_platform(member)

    if config.guild_id:
        guild = discord.Object(id=config.guild_id)
        synced = await bot.tree.sync(guild=guild)
        # Commands are declared for this guild when DISCORD_GUILD_ID is set.
        # Syncing the empty global tree removes older global registrations,
        # which otherwise appear beside the guild commands as duplicates.
        await bot.tree.sync()
        logger.info("Synced %s slash command(s) to guild %s", len(synced), config.guild_id)
    else:
        synced = await bot.tree.sync()
        logger.info("Synced %s global slash command(s)", len(synced))


def is_main_guild(guild: discord.abc.Snowflake | None) -> bool:
    """Member and role events from any other server the bot is in must not touch the platform's records."""
    return not config.guild_id or (guild is not None and guild.id == config.guild_id)


@bot.event
async def on_member_join(member: discord.Member) -> None:
    if not is_main_guild(member.guild):
        return
    await send_welcome(member)
    await sync_member_to_platform(member)


@bot.event
async def on_member_update(before: discord.Member, after: discord.Member) -> None:
    if not is_main_guild(after.guild):
        return
    await sync_member_to_platform(after)
    if bot_sync and [role.id for role in before.roles] != [role.id for role in after.roles]:
        await bot_sync.log("role_change", None, after.id, "Discord role change", {"roles":[r.id for r in before.roles]}, {"roles":[r.id for r in after.roles]})


@bot.event
async def on_presence_update(before: discord.Member, after: discord.Member) -> None:
    # Activity changes fire this too; only the online status matters to the platform.
    if before.status != after.status and after.guild.id == config.guild_id:
        await sync_member_to_platform(after)


@bot.event
async def on_member_remove(member: discord.Member) -> None:
    if not bot_sync or not is_main_guild(member.guild):
        return
    # A kick shows up in the guild audit log; anything else is a voluntary leave.
    kicked_by, reason = None, None
    try:
        async for entry in member.guild.audit_logs(limit=5, action=discord.AuditLogAction.kick):
            if entry.target and entry.target.id == member.id and (datetime.now(timezone.utc) - entry.created_at).total_seconds() < 60:
                kicked_by, reason = entry.user.id if entry.user else None, entry.reason
                break
    except discord.HTTPException:
        logger.warning("Cannot read the audit log to detect kicks (needs View Audit Log)")
    await bot_sync.mark_left(member.id, kicked_by, reason)


async def sync_voice_to_platform(guild: discord.Guild) -> None:
    if bot_sync and guild.id == config.guild_id:
        try:
            await bot_sync.sync_voice_channels(guild)
        except Exception:
            logger.exception("Could not sync voice channels")


@bot.event
async def on_voice_state_update(member: discord.Member, before: discord.VoiceState, after: discord.VoiceState) -> None:
    if before.channel != after.channel:
        await sync_voice_to_platform(member.guild)


@bot.event
async def on_guild_channel_create(channel: discord.abc.GuildChannel) -> None:
    if isinstance(channel, (discord.VoiceChannel, discord.StageChannel)):
        await sync_voice_to_platform(channel.guild)
    elif isinstance(channel, discord.TextChannel) and channel.guild.id == config.guild_id:
        await publish_channels()


@bot.event
async def on_guild_channel_update(before: discord.abc.GuildChannel, after: discord.abc.GuildChannel) -> None:
    if isinstance(after, (discord.VoiceChannel, discord.StageChannel)):
        await sync_voice_to_platform(after.guild)
    elif isinstance(after, discord.TextChannel) and after.guild.id == config.guild_id and (before.name, before.category_id, before.position) != (after.name, after.category_id, after.position):
        await publish_channels()


@bot.event
async def on_guild_channel_delete(channel: discord.abc.GuildChannel) -> None:
    if isinstance(channel, (discord.VoiceChannel, discord.StageChannel)):
        await sync_voice_to_platform(channel.guild)
    elif isinstance(channel, discord.TextChannel) and channel.guild.id == config.guild_id:
        await publish_channels()


@bot.event
async def on_guild_role_create(role: discord.Role) -> None:
    if bot_sync and is_main_guild(role.guild):
        await bot_sync.sync_roles(role.guild)


@bot.event
async def on_guild_role_update(before: discord.Role, after: discord.Role) -> None:
    if bot_sync and is_main_guild(after.guild):
        await bot_sync.sync_roles(after.guild)


@bot.event
async def on_guild_role_delete(role: discord.Role) -> None:
    if bot_sync and is_main_guild(role.guild):
        await bot_sync.sync_roles(role.guild)


@bot.tree.command(name="base", description="Post the Phoenix Order base information embed.", guild=COMMAND_GUILD)
@app_commands.checks.has_permissions(manage_guild=True)
async def base(interaction: discord.Interaction) -> None:
    if not interaction.guild:
        await interaction.response.send_message(
            "This command can only be used inside a server.",
            ephemeral=True,
        )
        return

    if not config.base_information_channel_id:
        if bot_sync:
            await bot_sync.record_base_info(
                asdict(load_base_info()), interaction.user.id, "/base", "failed",
                error="BASE_INFORMATION_CHANNEL_ID is not set in the bot .env file.",
            )
        await interaction.response.send_message(
            "BASE_INFORMATION_CHANNEL_ID is not set in the bot .env file.",
            ephemeral=True,
        )
        return

    info = load_base_info()
    try:
        action = await post_or_update_base_embed(interaction.guild, info)
    except (discord.Forbidden, discord.HTTPException, discord.InvalidData, TypeError, RuntimeError) as error:
        if bot_sync:
            await bot_sync.record_base_info(asdict(info), interaction.user.id, "/base", "failed", error=str(error))
        await interaction.response.send_message(f"Could not post the base embed: {error}", ephemeral=True)
        return
    if bot_sync:
        await bot_sync.record_base_info(asdict(info), interaction.user.id, "/base", action)

    await interaction.response.send_message(
        f"Phoenix Order base information {action} in <#{config.base_information_channel_id}>.",
        ephemeral=True,
    )


@bot.tree.command(name="updatebase", description="Update the Phoenix Order base information embed.", guild=COMMAND_GUILD)
@app_commands.describe(
    party_name="New party name to show on the base information embed.",
    party_password="New party password; posted to the daily password channel.",
    base_location="New base location to show on the base information embed.",
)
@app_commands.checks.has_permissions(manage_guild=True)
async def updatebase(
    interaction: discord.Interaction,
    party_name: str | None = None,
    party_password: str | None = None,
    base_location: str | None = None,
) -> None:
    if not interaction.guild:
        await interaction.response.send_message(
            "This command can only be used inside a server.",
            ephemeral=True,
        )
        return

    info = load_base_info()
    previous_info = asdict(info)
    if party_name is not None:
        info.party_name = party_name
    if party_password is not None:
        info.party_password = party_password
    if base_location is not None:
        info.base_location = base_location

    info.updated_by = interaction.user.display_name
    info.updated_at = now_label()
    save_base_info(info)

    try:
        action = await post_or_update_base_embed(interaction.guild, info)
    except (discord.Forbidden, discord.HTTPException, discord.InvalidData, TypeError, RuntimeError) as error:
        if bot_sync:
            await bot_sync.record_base_info(asdict(info), interaction.user.id, "/updatebase", "failed", previous_info, str(error))
        await interaction.response.send_message(
            str(error),
            ephemeral=True,
        )
        return

    if bot_sync:
        await bot_sync.record_base_info(asdict(info), interaction.user.id, "/updatebase", action, previous_info)
    if party_password is not None and info.party_password != previous_info["party_password"]:
        await post_password_embed(interaction.guild, info, interaction.user.display_name)

    if action == "updated":
        message = "Phoenix Order base information updated."
    else:
        message = f"Phoenix Order base information posted in <#{config.base_information_channel_id}>."
    await interaction.response.send_message(message, ephemeral=True)


@bot.tree.command(name="postloa", description="Post the Phoenix Order LOA request embed.", guild=COMMAND_GUILD)
@app_commands.checks.has_permissions(manage_guild=True)
async def postloa(interaction: discord.Interaction) -> None:
    if not interaction.guild:
        await interaction.response.send_message(
            "This command can only be used inside a server.",
            ephemeral=True,
        )
        return

    if not config.loa_application_channel_id:
        await interaction.response.send_message(
            "LOA_APPLICATION_CHANNEL_ID is not set in the bot .env file.",
            ephemeral=True,
        )
        return

    channel = await get_messageable_channel(
        interaction.guild,
        config.loa_application_channel_id,
    )
    await channel.send(embed=build_loa_request_embed(), view=LOARequestView())
    await interaction.response.send_message(
        f"LOA request embed posted in <#{config.loa_application_channel_id}>.",
        ephemeral=True,
    )


@bot.tree.command(name="configurerank", description="Configure a Discord role as a Phoenix Order rank.", guild=COMMAND_GUILD)
@app_commands.describe(role="Discord role to treat as a rank", position="Higher number means more authority", staff_access="Can this rank access the dashboard?", permissions="Comma-separated: admin,members.read,members.rank,blacklist.manage,loa.read,loa.manage,audit.read,meetings.manage")
@app_commands.checks.has_permissions(manage_guild=True)
async def configure_rank(
    interaction: discord.Interaction,
    role: discord.Role,
    position: app_commands.Range[int, 0, 10000],
    staff_access: bool = False,
    permissions: str = "",
) -> None:
    if not bot_sync:
        await interaction.response.send_message("Platform database dependencies are not installed.", ephemeral=True)
        return
    allowed = {"admin", "members.read", "members.rank", "blacklist.manage", "loa.read", "loa.manage", "audit.read", "meetings.manage"}
    requested = [item.strip() for item in permissions.split(",") if item.strip()]
    invalid = set(requested) - allowed
    if invalid:
        await interaction.response.send_message(f"Unknown permission(s): {', '.join(sorted(invalid))}", ephemeral=True)
        return
    await bot_sync.configure_rank(role.id, role.name, position, staff_access, requested, interaction.user.id)
    await interaction.response.send_message(f"Configured {role.mention} as rank position {position}.", ephemeral=True)


@bot.tree.command(name="looksteam", description="Look up a SteamID64 deep profile.", guild=COMMAND_GUILD)
@app_commands.describe(steam_id64="The player's 17-digit SteamID64.")
async def looksteam(interaction: discord.Interaction, steam_id64: str) -> None:
    if not steam_id64.isdigit() or len(steam_id64) != 17:
        await interaction.response.send_message(
            "SteamID64 must be a 17-digit number.",
            ephemeral=True,
        )
        return

    await interaction.response.defer(thinking=True)

    try:
        profile = await fetch_steam_deep_profile(steam_id64)
    except RuntimeError as error:
        await interaction.followup.send(str(error), ephemeral=True)
        return

    await interaction.followup.send(embed=build_steam_deep_profile_embed(profile))


@bot.tree.command(name="blacklist", description="Post a Phoenix Order blacklist embed.", guild=COMMAND_GUILD)
@app_commands.describe(
    steam_id64="The player's 17-digit SteamID64.",
    reason="Why this player is blacklisted.",
    in_game_name="Optional in-game name, shown separately from the Steam name.",
)
@app_commands.checks.has_permissions(manage_guild=True)
async def blacklist(
    interaction: discord.Interaction,
    steam_id64: str,
    reason: str,
    in_game_name: str | None = None,
) -> None:
    if not interaction.guild:
        await interaction.response.send_message(
            "This command can only be used inside a server.",
            ephemeral=True,
        )
        return

    if not steam_id64.isdigit() or len(steam_id64) != 17:
        await interaction.response.send_message(
            "SteamID64 must be a 17-digit number.",
            ephemeral=True,
        )
        return

    if not config.blacklist_channel_id:
        await interaction.response.send_message(
            "BLACKLIST_CHANNEL_ID is not set in the bot .env file.",
            ephemeral=True,
        )
        return

    await interaction.response.defer(thinking=True, ephemeral=True)

    try:
        player = await fetch_steam_player(steam_id64)
    except RuntimeError as error:
        await interaction.followup.send(str(error), ephemeral=True)
        return

    blacklist_id = await bot_sync.allocate_blacklist_id() if bot_sync else next_blacklist_id()
    embed = build_blacklist_embed(
        blacklist_id=blacklist_id,
        player=player,
        in_game_name=in_game_name,
        reason=reason,
        blacklisted_by=interaction.user,
    )
    try:
        channel = await get_messageable_channel(interaction.guild, config.blacklist_channel_id)
        message = await channel.send(embed=embed)
        if bot_sync:
            await bot_sync.record_blacklist(
                blacklist_id, steam_id64, in_game_name, reason, interaction.user.id,
                {"persona_name": player.persona_name, "profile_url": player.profile_url, "avatar_url": player.avatar_url},
                config.blacklist_channel_id, message.id,
            )
    except (discord.Forbidden, discord.HTTPException, TypeError) as error:
        await interaction.followup.send(
            f"Could not post in <#{config.blacklist_channel_id}>: {error}",
            ephemeral=True,
        )
        return

    await interaction.followup.send(
        f"Blacklist posted in <#{config.blacklist_channel_id}>.",
        ephemeral=True,
    )


@bot.tree.command(name="purge", description="Permanently remove every message from a text channel.", guild=COMMAND_GUILD)
@app_commands.describe(
    confirm="You must select True to confirm permanent deletion.",
    channel="Channel to clear; defaults to the current channel.",
    reason="Reason recorded in the Phoenix Order purge audit log.",
)
@app_commands.checks.has_permissions(administrator=True)
@app_commands.checks.bot_has_permissions(manage_messages=True, read_message_history=True)
@app_commands.checks.cooldown(1, 30.0, key=lambda interaction: interaction.user.id)
async def purge(
    interaction: discord.Interaction,
    confirm: bool,
    channel: discord.TextChannel | None = None,
    reason: app_commands.Range[str, 3, 500] = "Administrative channel cleanup",
) -> None:
    if not interaction.guild:
        await interaction.response.send_message("This command can only be used inside the server.", ephemeral=True)
        return
    if not confirm:
        await interaction.response.send_message("Purge cancelled. Run the command again with Confirm set to True.", ephemeral=True)
        return
    target = channel or interaction.channel
    if not isinstance(target, discord.TextChannel) or target.guild.id != interaction.guild.id:
        await interaction.response.send_message("Select a text channel from this server.", ephemeral=True)
        return

    await interaction.response.defer(thinking=True, ephemeral=True)
    deleted = await target.purge(
        limit=None,
        reason=f"Phoenix Order purge by {interaction.user} ({interaction.user.id}): {reason}",
    )
    if bot_sync:
        await bot_sync.log(
            "channel_purged",
            interaction.user.id,
            None,
            reason,
            None,
            {"channel_id": target.id, "channel_name": target.name, "deleted_messages": len(deleted)},
        )
    await interaction.followup.send(
        f"Deleted {len(deleted)} messages from {target.mention}. Audit delivery queued for <#{config.purge_log_channel_id}>.",
        ephemeral=True,
    )


@purge.error
async def purge_error(interaction: discord.Interaction, error: app_commands.AppCommandError) -> None:
    if isinstance(error, app_commands.MissingPermissions):
        message = "Only members with the Discord Administrator permission can use `/purge`."
    elif isinstance(error, app_commands.BotMissingPermissions):
        message = "The bot needs Manage Messages and Read Message History in that channel."
    elif isinstance(error, app_commands.CommandOnCooldown):
        message = f"Please wait {error.retry_after:.0f} seconds before using `/purge` again."
    else:
        raise error
    if interaction.response.is_done():
        await interaction.followup.send(message, ephemeral=True)
    else:
        await interaction.response.send_message(message, ephemeral=True)


@base.error
@updatebase.error
@postloa.error
@configure_rank.error
@looksteam.error
@blacklist.error
async def base_command_error(
    interaction: discord.Interaction,
    error: app_commands.AppCommandError,
) -> None:
    if isinstance(error, app_commands.MissingPermissions):
        await interaction.response.send_message(
            "You need Manage Server permission to use this command.",
            ephemeral=True,
        )
        return
    raise error


if __name__ == "__main__":
    bot.run(config.token)

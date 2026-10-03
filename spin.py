"""/spin: build a ready-filled giveaway wheel link from Discord members.

By default the names are saved as a Phoenix Order wheel (/wheel/<id> on the website);
pickerwheel.com stays available through the "site" option and as a fallback.
"""

import io
import logging
import os
import re
import unicodedata
from urllib.parse import quote

import aiohttp
import discord
from discord import app_commands

# Same optional bridge as bot.py: without the platform packages only pickerwheel works.
try:
    from backend.app import bot_sync
except ImportError:  # pragma: no cover - legacy bot-only installation
    bot_sync = None

logger = logging.getLogger(__name__)

PHOENIX_WHEEL_BASE = os.getenv("PUBLIC_APP_URL", "").rstrip("/") + "/wheel/"

WHEEL_BASE = "https://pickerwheel.com/?choices="
WHEEL_EXTRA = "&mute=false&confetti=true"
GENERIC_LINK = "<https://pickerwheel.com/>"
DEFAULT_SHOW_LIST = False  # used when the "list" option is left empty
MAX_LINK_LENGTH = 1500
MAX_MESSAGE_LENGTH = 1950
URL_PATTERN = re.compile(r"^https?://\S+$")


def looks_like_url(value: object) -> bool:
    return isinstance(value, str) and bool(URL_PATTERN.match(value.strip()))


async def shorten(long_url: str) -> str | None:
    """Return a TinyURL short link, or None if the service failed."""
    try:
        timeout = aiohttp.ClientTimeout(total=7)
        async with aiohttp.ClientSession(timeout=timeout) as session:
            async with session.get(
                "https://tinyurl.com/api-create.php", params={"url": long_url}
            ) as response:
                out = (await response.text()).strip() if response.status == 200 else None
    except (aiohttp.ClientError, TimeoutError) as error:
        logger.warning("[spin] TinyURL failed: %s", error)
        return None
    if looks_like_url(out):
        return out
    logger.warning("[spin] TinyURL did not return a link: %s", str(out)[:120])
    return None


async def build_phoenix_link(names: list[str], title: str, actor_id: int) -> str | None:
    """Save the names as a Phoenix Order wheel; None if the website isn't available."""
    if not bot_sync or PHOENIX_WHEEL_BASE == "/wheel/":
        return None
    try:
        wheel_id = await bot_sync.create_wheel(names, title, "discord", actor_id)
    except Exception:  # database down or not migrated: fall back to pickerwheel
        logger.exception("[spin] could not save the Phoenix wheel")
        return None
    return PHOENIX_WHEEL_BASE + wheel_id


async def build_header(names: list[str], site: str, title: str, actor_id: int) -> tuple[str, bool]:
    if site == "phoenix":
        link = await build_phoenix_link(names, title, actor_id)
        if link:
            return f"**{len(names)} names.** Open the Phoenix Order wheel, already filled: <{link}>", True


    # NFKC turns fancy Unicode fonts into plain letters (shorter link, readable on the wheel);
    # commas separate the names in the link, so a comma inside a name becomes a space.
    choices = ",".join(
        quote(unicodedata.normalize("NFKC", name).replace(",", " "), safe="")
        for name in names
    )
    long_url = WHEEL_BASE + choices + WHEEL_EXTRA
    label = f"**{len(names)} names.** Open the wheel, already filled:"

    if len(long_url) <= MAX_LINK_LENGTH:
        return f"{label} <{long_url}>", True

    short = await shorten(long_url)
    if short:
        return f"{label} <{short}>", True

    return (
        f"**{len(names)} names.** Couldn't build a link, paste them into the wheel: {GENERIC_LINK}",
        False,
    )


async def send_names(
    interaction: discord.Interaction,
    names: list[str],
    show_list: bool | None,
    site: app_commands.Choice[str] | None,
    title: str,
) -> None:
    if not names:
        await interaction.followup.send("No names found.")
        return

    header, linked = await build_header(names, site.value if site else DEFAULT_SITE, title, interaction.user.id)
    if show_list is None:
        show_list = DEFAULT_SHOW_LIST

    # Only the link was requested, and we have one: done.
    if not show_list and linked:
        await interaction.followup.send(header)
        return

    text = "\n".join(names)
    body = f"{header}\n```\n{text}\n```"
    if len(body) <= MAX_MESSAGE_LENGTH:
        await interaction.followup.send(body)
        return

    # Too long for one message: send the list as a file.
    await interaction.followup.send(
        f"{header}\n(The list is too long for a message, so it's attached as a file.)",
        file=discord.File(io.BytesIO(text.encode("utf-8")), filename="names.txt"),
    )


spin_group = app_commands.Group(name="spin", description="Get a list of names to paste into a wheel")
LIST_DESCRIPTION = "Also show the list of names (default: no)"
SITE_DESCRIPTION = "Which wheel to open (default: Phoenix Order)"
DEFAULT_SITE = "phoenix"
SITE_CHOICES = [
    app_commands.Choice(name="Phoenix Order wheel", value="phoenix"),
    app_commands.Choice(name="PickerWheel", value="pickerwheel"),
]


@spin_group.command(name="getvcnames", description="Names of everyone in your voice channel")
@app_commands.describe(list=LIST_DESCRIPTION, site=SITE_DESCRIPTION)
@app_commands.choices(site=SITE_CHOICES)
@app_commands.guild_only()
async def spin_vc(
    interaction: discord.Interaction, list: bool | None = None, site: app_commands.Choice[str] | None = None
) -> None:
    voice = getattr(interaction.user, "voice", None)
    if not voice or not voice.channel:
        await interaction.response.send_message("Join a voice channel first.", ephemeral=True)
        return
    await interaction.response.defer(thinking=True)  # building the link can take a few seconds
    names = [m.display_name for m in voice.channel.members if not m.bot]
    await send_names(interaction, names, list, site, f"Voice: {voice.channel.name}")


@spin_group.command(name="getrole", description="Names of all members with a given role")
@app_commands.describe(role="The role", list=LIST_DESCRIPTION, site=SITE_DESCRIPTION)
@app_commands.choices(site=SITE_CHOICES)
@app_commands.guild_only()
async def spin_role(
    interaction: discord.Interaction,
    role: discord.Role,
    list: bool | None = None,
    site: app_commands.Choice[str] | None = None,
) -> None:
    await interaction.response.defer(thinking=True)
    names = [m.display_name for m in role.members if not m.bot]
    await send_names(interaction, names, list, site, f"Role: {role.name}")


@spin_group.command(name="getall", description="Names of all members of the server")
@app_commands.describe(list=LIST_DESCRIPTION, site=SITE_DESCRIPTION)
@app_commands.choices(site=SITE_CHOICES)
@app_commands.guild_only()
async def spin_all(
    interaction: discord.Interaction, list: bool | None = None, site: app_commands.Choice[str] | None = None
) -> None:
    await interaction.response.defer(thinking=True)
    names = [m.display_name for m in interaction.guild.members if not m.bot]
    await send_names(interaction, names, list, site, f"All members of {interaction.guild.name}")

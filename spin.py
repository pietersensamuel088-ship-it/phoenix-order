"""/spin: build a ready-filled pickerwheel.com link from Discord members."""

import io
import logging
import re
import unicodedata
from urllib.parse import quote

import aiohttp
import discord
from discord import app_commands

logger = logging.getLogger(__name__)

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


async def build_header(names: list[str]) -> tuple[str, bool]:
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


async def send_names(interaction: discord.Interaction, names: list[str], show_list: bool | None) -> None:
    if not names:
        await interaction.followup.send("No names found.")
        return

    header, linked = await build_header(names)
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


@spin_group.command(name="getvcnames", description="Names of everyone in your voice channel")
@app_commands.describe(list=LIST_DESCRIPTION)
@app_commands.guild_only()
async def spin_vc(interaction: discord.Interaction, list: bool | None = None) -> None:
    voice = getattr(interaction.user, "voice", None)
    if not voice or not voice.channel:
        await interaction.response.send_message("Join a voice channel first.", ephemeral=True)
        return
    await interaction.response.defer(thinking=True)  # building the link can take a few seconds
    names = [m.display_name for m in voice.channel.members if not m.bot]
    await send_names(interaction, names, list)


@spin_group.command(name="getrole", description="Names of all members with a given role")
@app_commands.describe(role="The role", list=LIST_DESCRIPTION)
@app_commands.guild_only()
async def spin_role(interaction: discord.Interaction, role: discord.Role, list: bool | None = None) -> None:
    await interaction.response.defer(thinking=True)
    names = [m.display_name for m in role.members if not m.bot]
    await send_names(interaction, names, list)


@spin_group.command(name="getall", description="Names of all members of the server")
@app_commands.describe(list=LIST_DESCRIPTION)
@app_commands.guild_only()
async def spin_all(interaction: discord.Interaction, list: bool | None = None) -> None:
    await interaction.response.defer(thinking=True)
    names = [m.display_name for m in interaction.guild.members if not m.bot]
    await send_names(interaction, names, list)

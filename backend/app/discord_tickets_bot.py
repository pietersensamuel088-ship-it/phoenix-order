"""Discord slash commands, persistent views, and closure archiver for the Phoenix Order Ticket System."""
from __future__ import annotations

import logging
from datetime import datetime, timezone

import discord
from discord import app_commands

from . import bot_sync
from .discord_tickets import (
    ALL_PRIORITIES,
    CLOSE_DELAY_MAP,
    all_staff_role_ids,
    can_user_cancel_close,
    can_user_claim_ticket,
    can_user_create_ticket,
    can_user_manage_ticket,
    can_user_request_close,
    format_notes_thread_name,
    format_ticket_channel_name,
    is_user_ticket_admin,
    is_user_ticket_staff,
    is_valid_snowflake,
)

logger = logging.getLogger("phoenix_order_bot.tickets")

PRIORITY_COLORS: dict[str, discord.Color] = {
    "Low": discord.Color.from_rgb(59, 130, 246),
    "Medium": discord.Color.from_rgb(255, 122, 26),
    "High": discord.Color.from_rgb(245, 158, 11),
    "Critical": discord.Color.from_rgb(229, 72, 77),
}

PRIORITY_BADGES: dict[str, str] = {
    "Low": "🔵 Low",
    "Medium": "🟠 Medium",
    "High": "🟡 High",
    "Critical": "🔴 Critical",
}

# In-memory locks to prevent duplicate rapid interactions
_inflight_creations: set[tuple[int, str]] = set()
_inflight_channels: set[int] = set()


def parse_hex_color(hex_str: str | None) -> discord.Color:
    if hex_str and hex_str.startswith("#") and len(hex_str) == 7:
        try:
            return discord.Color(int(hex_str[1:], 16))
        except ValueError:
            pass
    return discord.Color.from_rgb(255, 90, 31)


def member_role_ids(user: discord.abc.User | discord.Member) -> tuple[set[int], bool]:
    roles = getattr(user, "roles", None) or []
    rids = {int(r.id) for r in roles if not getattr(r, "is_default", lambda: False)()}
    perms = getattr(user, "guild_permissions", None)
    is_admin = bool(getattr(perms, "administrator", False) or getattr(perms, "manage_guild", False))
    return rids, is_admin


def build_ticket_panel_embed(cfg: dict) -> discord.Embed:
    embed = discord.Embed(
        title=cfg.get("panel_title") or "Phoenix Order — Support & Tickets",
        description=cfg.get("panel_description")
        or "Select a category from the dropdown menu below to open a private ticket channel with Phoenix Order staff.",
        color=parse_hex_color(cfg.get("panel_color")),
    )
    enabled_types = [t for t in (cfg.get("ticket_types") or []) if t.get("enabled", True)]
    if enabled_types:
        lines = []
        for t in enabled_types:
            emoji = f"{t['emoji']} " if t.get("emoji") else "• "
            desc = f" — {t['description']}" if t.get("description") else ""
            lines.append(f"{emoji}**{t['name']}**{desc}")
        embed.add_field(name="Available Categories", value="\n".join(lines)[:1024], inline=False)
    footer = cfg.get("panel_footer") or "Phoenix Order Ticket System"
    embed.set_footer(text=footer)
    return embed


def build_ticket_control_embed(ticket: dict, cfg: dict) -> discord.Embed:
    prio = ticket.get("priority") or "Medium"
    status = ticket.get("status") or "open"
    color = PRIORITY_COLORS.get(prio, parse_hex_color(cfg.get("panel_color")))
    embed = discord.Embed(
        title=f"🎟️ Ticket #{ticket.get('ticket_number', '?'):04d} — {ticket.get('type_name', 'Ticket')}",
        description=cfg.get("welcome_message")
        or "Welcome to your ticket! Phoenix Order staff will assist you shortly.",
        color=color,
    )
    embed.add_field(name="Ticket ID", value=f"`{ticket.get('ticket_code')}`", inline=True)
    embed.add_field(name="Category", value=str(ticket.get("type_name") or "Support"), inline=True)
    embed.add_field(name="Priority", value=PRIORITY_BADGES.get(prio, prio), inline=True)
    embed.add_field(name="Opened By", value=f"<@{ticket.get('creator_id')}>", inline=True)
    claimed_by = ticket.get("claimed_by_id")
    embed.add_field(
        name="Claimed By",
        value=f"<@{claimed_by}> (`{ticket.get('claimed_by_name')}`)" if claimed_by else "*Unclaimed*",
        inline=True,
    )
    status_label = {
        "open": "🟢 Open",
        "close_pending": "⏳ Closure Pending",
        "closed": "🔒 Closed",
    }.get(status, status)
    embed.add_field(name="Status", value=status_label, inline=True)

    if status == "close_pending" and ticket.get("close_at"):
        try:
            unix = int(datetime.fromisoformat(ticket["close_at"]).timestamp())
            embed.add_field(
                name="Scheduled Closure",
                value=f"<t:{unix}:F> (<t:{unix}:R>)\n**Reason:** {ticket.get('close_reason') or 'No reason given'}",
                inline=False,
            )
        except Exception:
            pass
    embed.set_footer(text="Use /ticket commands or the buttons below to manage this ticket.")
    return embed


def build_close_pending_embed(ticket: dict) -> discord.Embed:
    close_at_str = ticket.get("close_at")
    unix = int(datetime.fromisoformat(close_at_str).timestamp()) if close_at_str else int(datetime.now(timezone.utc).timestamp())
    embed = discord.Embed(
        title="⏳ Ticket Closure Requested",
        description=(
            f"<@{ticket.get('close_requested_by_id')}> requested to close this ticket.\n\n"
            f"**Scheduled Closure:** <t:{unix}:F> (<t:{unix}:R>)\n"
            f"**Reason:** {ticket.get('close_reason') or 'Resolved'}\n\n"
            "When the timer expires, the full transcript will be permanently archived and this channel will be deleted. "
            "If you still need help, click **Cancel Closure** below or run `/ticket close-cancel`."
        ),
        color=discord.Color.orange(),
        timestamp=datetime.now(timezone.utc),
    )
    embed.set_footer(text=f"Ticket {ticket.get('ticket_code')}")
    return embed


async def refresh_control_message(channel: discord.abc.Messageable, ticket: dict, cfg: dict | None = None) -> None:
    """Update the pinned/top ticket control embed in place if it exists."""
    msg_id = ticket.get("control_message_id")
    if not msg_id or not hasattr(channel, "get_partial_message"):
        return
    cfg = cfg or await bot_sync.get_ticket_settings()
    try:
        partial = channel.get_partial_message(int(msg_id))
        await partial.edit(embed=build_ticket_control_embed(ticket, cfg), view=TicketControlView())
    except (discord.NotFound, discord.Forbidden, discord.HTTPException):
        pass


class TicketTypeSelect(discord.ui.Select):
    def __init__(self, cfg: dict | None = None) -> None:
        cfg = cfg or {}
        enabled_types = [t for t in (cfg.get("ticket_types") or []) if t.get("enabled", True)]
        options: list[discord.SelectOption] = []
        for t in enabled_types[:25]:
            kwargs: dict = {
                "label": str(t["name"])[:100],
                "value": str(t["key"])[:100],
                "description": str(t.get("description") or "")[:100] or None,
            }
            emoji = str(t.get("emoji") or "").strip()
            if emoji:
                kwargs["emoji"] = emoji
            options.append(discord.SelectOption(**kwargs))
        if not options:
            options.append(
                discord.SelectOption(
                    label="Support",
                    value="support",
                    description="Open a support ticket",
                )
            )
        super().__init__(
            custom_id="po_ticket:panel_select",
            placeholder=str(cfg.get("panel_placeholder") or "Select a ticket category…")[:150],
            min_values=1,
            max_values=1,
            options=options,
        )

    async def callback(self, interaction: discord.Interaction) -> None:
        selected_key = self.values[0] if self.values else None
        if not selected_key:
            await interaction.response.send_message("Please select a valid ticket category.", ephemeral=True)
            return
        await handle_create_ticket_interaction(interaction, selected_key)


class TicketPanelView(discord.ui.View):
    def __init__(self, cfg: dict | None = None) -> None:
        super().__init__(timeout=None)
        self.add_item(TicketTypeSelect(cfg))


class TicketCloseRequestModal(discord.ui.Modal, title="Request Ticket Closure"):
    delay = discord.ui.TextInput(
        label="Delay (15m, 1h, 6h, 12h, 24h, 3d)",
        placeholder="e.g. 1h, 24h, 15m, 6h, 12h, or 3d",
        default="1h",
        min_length=2,
        max_length=10,
        required=True,
    )
    reason = discord.ui.TextInput(
        label="Reason for closing",
        style=discord.TextStyle.paragraph,
        placeholder="Explain why this ticket is being closed…",
        min_length=3,
        max_length=500,
        required=True,
    )

    async def on_submit(self, interaction: discord.Interaction) -> None:
        raw_delay = self.delay.value.strip().lower()
        # Normalize common inputs like "15 minutes" -> "15m"
        aliases = {
            "15m": "15m",
            "15 min": "15m",
            "15 minutes": "15m",
            "1h": "1h",
            "1 hour": "1h",
            "6h": "6h",
            "6 hours": "6h",
            "12h": "12h",
            "12 hours": "12h",
            "24h": "24h",
            "24 hours": "24h",
            "1d": "24h",
            "3d": "3d",
            "3 days": "3d",
        }
        delay_key = aliases.get(raw_delay, raw_delay)
        await handle_close_request(interaction, delay_key, self.reason.value.strip())


class TicketControlView(discord.ui.View):
    def __init__(self) -> None:
        super().__init__(timeout=None)

    @discord.ui.button(
        label="Claim Ticket",
        style=discord.ButtonStyle.primary,
        emoji="🙋",
        custom_id="po_ticket:btn_claim",
    )
    async def claim_button(self, interaction: discord.Interaction, button: discord.ui.Button) -> None:
        await handle_claim_ticket(interaction)

    @discord.ui.button(
        label="Release Claim",
        style=discord.ButtonStyle.secondary,
        emoji="🔓",
        custom_id="po_ticket:btn_release",
    )
    async def release_button(self, interaction: discord.Interaction, button: discord.ui.Button) -> None:
        await handle_release_claim(interaction)

    @discord.ui.button(
        label="Staff Notes",
        style=discord.ButtonStyle.secondary,
        emoji="📝",
        custom_id="po_ticket:btn_notes",
    )
    async def notes_button(self, interaction: discord.Interaction, button: discord.ui.Button) -> None:
        await handle_notes_thread(interaction)

    @discord.ui.button(
        label="Request Close",
        style=discord.ButtonStyle.danger,
        emoji="🔒",
        custom_id="po_ticket:btn_close_modal",
    )
    async def close_modal_button(self, interaction: discord.Interaction, button: discord.ui.Button) -> None:
        await interaction.response.send_modal(TicketCloseRequestModal())


class TicketClosePendingView(discord.ui.View):
    def __init__(self) -> None:
        super().__init__(timeout=None)

    @discord.ui.button(
        label="Cancel Closure",
        style=discord.ButtonStyle.secondary,
        emoji="↩️",
        custom_id="po_ticket:btn_cancel_close",
    )
    async def cancel_close_button(self, interaction: discord.Interaction, button: discord.ui.Button) -> None:
        await handle_cancel_close(interaction)

    @discord.ui.button(
        label="Close Now",
        style=discord.ButtonStyle.danger,
        emoji="🔒",
        custom_id="po_ticket:btn_close_now",
    )
    async def close_now_button(self, interaction: discord.Interaction, button: discord.ui.Button) -> None:
        await handle_close_now(interaction)


# ---------------------------------------------------------------------------
# Core Interaction Handlers
# ---------------------------------------------------------------------------
async def handle_create_ticket_interaction(interaction: discord.Interaction, type_key: str) -> None:
    if not interaction.guild or not isinstance(interaction.user, discord.Member):
        await interaction.response.send_message("Tickets can only be created inside the server.", ephemeral=True)
        return

    lock_key = (interaction.user.id, type_key)
    if lock_key in _inflight_creations:
        await interaction.response.send_message(
            "Your ticket is already being created — please wait a moment.",
            ephemeral=True,
        )
        return

    _inflight_creations.add(lock_key)
    try:
        cfg = await bot_sync.get_ticket_settings()
        rids, is_admin = member_role_ids(interaction.user)
        if not can_user_create_ticket(rids, is_admin, cfg):
            await interaction.response.send_message(
                "You do not have permission to open tickets in this server.",
                ephemeral=True,
            )
            return

        ticket_type = next(
            (t for t in (cfg.get("ticket_types") or []) if t.get("key") == type_key),
            None,
        )
        if not ticket_type or not ticket_type.get("enabled", True):
            await interaction.response.send_message(
                "That ticket category is currently disabled or unavailable.",
                ephemeral=True,
            )
            return

        cat_id_str = str(ticket_type.get("category_id") or "").strip()
        if not is_valid_snowflake(cat_id_str):
            await interaction.response.send_message(
                "This ticket category does not have a valid Discord category ID configured.",
                ephemeral=True,
            )
            return
        cat_id = int(cat_id_str)
        category = interaction.guild.get_channel(cat_id)
        if category is None:
            try:
                category = await interaction.guild.fetch_channel(cat_id)
            except (discord.NotFound, discord.Forbidden, discord.HTTPException):
                category = None
        if not isinstance(category, discord.CategoryChannel):
            await interaction.response.send_message(
                f"Discord category `{cat_id}` for **{ticket_type['name']}** could not be found. Please ask an administrator to check Ticket Settings.",
                ephemeral=True,
            )
            return

        await interaction.response.defer(thinking=True, ephemeral=True)

        ticket_number = await bot_sync.allocate_discord_ticket_number()
        channel_name = format_ticket_channel_name(
            cfg.get("channel_naming_format") or "ticket-{id}",
            ticket_number,
            type_key=ticket_type["key"],
            username=interaction.user.name,
        )
        ticket_code = f"ticket-{ticket_number:04d}"

        # Build channel permission overwrites: private to ticket owner, configured staff roles, and the bot
        overwrites: dict[discord.Role | discord.Member, discord.PermissionOverwrite] = {
            interaction.guild.default_role: discord.PermissionOverwrite(view_channel=False),
            interaction.user: discord.PermissionOverwrite(
                view_channel=True,
                send_messages=True,
                read_message_history=True,
                attach_files=True,
                embed_links=True,
            ),
        }
        if interaction.guild.me:
            overwrites[interaction.guild.me] = discord.PermissionOverwrite(
                view_channel=True,
                send_messages=True,
                read_message_history=True,
                manage_channels=True,
                manage_messages=True,
                manage_threads=True,
                create_private_threads=True,
                send_messages_in_threads=True,
            )

        staff_mentions: list[str] = []
        for role_id in sorted(all_staff_role_ids(cfg)):
            role = interaction.guild.get_role(role_id)
            if role:
                overwrites[role] = discord.PermissionOverwrite(
                    view_channel=True,
                    send_messages=True,
                    read_message_history=True,
                    attach_files=True,
                    embed_links=True,
                    manage_messages=True,
                    manage_threads=True,
                )
                staff_mentions.append(role.mention)

        try:
            channel = await interaction.guild.create_text_channel(
                name=channel_name,
                category=category,
                overwrites=overwrites,
                topic=f"Phoenix Order Ticket {ticket_code} ({ticket_type['name']}) • Opened by {interaction.user.display_name} ({interaction.user.id})",
                reason=f"Ticket {ticket_code} opened by {interaction.user} ({interaction.user.id})",
            )
        except (discord.Forbidden, discord.HTTPException) as exc:
            await interaction.followup.send(f"Could not create ticket channel: {exc}", ephemeral=True)
            return

        default_priority = cfg.get("default_priority") or "Medium"
        avatar_url = str(interaction.user.display_avatar.url) if getattr(interaction.user, "display_avatar", None) else None

        ticket_record = await bot_sync.create_discord_ticket(
            ticket_number=ticket_number,
            ticket_code=ticket_code,
            type_key=ticket_type["key"],
            type_name=ticket_type["name"],
            category_id=cat_id,
            channel_id=channel.id,
            channel_name=channel.name,
            creator_id=interaction.user.id,
            creator_name=interaction.user.display_name,
            creator_avatar=avatar_url,
            priority=default_priority,
        )

        ping_line = f"{interaction.user.mention}" + (f" {' '.join(staff_mentions)}" if staff_mentions else "")
        try:
            control_msg = await channel.send(
                content=ping_line,
                embed=build_ticket_control_embed(ticket_record, cfg),
                view=TicketControlView(),
            )
            await bot_sync.set_ticket_control_message(ticket_record["id"], control_msg.id)
        except (discord.Forbidden, discord.HTTPException):
            logger.exception("Could not send initial control embed in ticket channel %s", channel.id)

        # Send real-time ticket opened log to configured Discord log channel
        try:
            await send_ticket_opened_log(
                guild=interaction.guild,
                ticket=ticket_record,
                creator=interaction.user,
                channel=channel,
                cfg=cfg,
            )
        except Exception:
            logger.exception("Could not send ticket opened log for %s", ticket_code)

        # Auto-create private staff notes thread if configured
        if cfg.get("notes_thread_enabled", True) and cfg.get("notes_auto_create", False):
            try:
                thread_name = format_notes_thread_name(
                    cfg.get("notes_thread_name_format") or "staff-notes-{id}",
                    ticket_number,
                    ticket_type["key"],
                )
                notes_thread = await channel.create_thread(
                    name=thread_name,
                    type=discord.ChannelType.private_thread,
                    invitable=False,
                    reason=f"Private staff notes for {ticket_code}",
                )
                await bot_sync.set_ticket_notes_thread(channel.id, notes_thread.id, interaction.guild.me.id if interaction.guild.me else 0, "System")
                await notes_thread.send(
                    f"🔒 **Private Staff Notes — `{ticket_code}`**\nOnly authorized staff and administrators can view this thread."
                )
                try:
                    await send_ticket_notes_created_log(
                        guild=interaction.guild,
                        ticket=ticket_record,
                        staff_user=interaction.guild.me or interaction.user,
                        thread=notes_thread,
                        channel=channel,
                        cfg=cfg,
                    )
                except Exception:
                    logger.exception("Could not send auto notes created log for %s", ticket_code)
            except Exception:
                logger.warning("Could not auto-create private notes thread for %s", ticket_code)

        await interaction.followup.send(
            f"Your **{ticket_type['name']}** ticket has been created: {channel.mention}",
            ephemeral=True,
        )
    finally:
        _inflight_creations.discard(lock_key)


async def handle_claim_ticket(interaction: discord.Interaction) -> None:
    if not interaction.guild or not interaction.channel:
        await interaction.response.send_message("Use this inside a server ticket channel.", ephemeral=True)
        return
    channel_id = interaction.channel.id
    if channel_id in _inflight_channels:
        await interaction.response.send_message("Another action is currently processing on this ticket.", ephemeral=True)
        return

    _inflight_channels.add(channel_id)
    try:
        cfg = await bot_sync.get_ticket_settings()
        rids, is_admin = member_role_ids(interaction.user)
        if not can_user_claim_ticket(rids, is_admin, cfg):
            await interaction.response.send_message("Only authorized staff members can claim tickets.", ephemeral=True)
            return

        ok, message, ticket = await bot_sync.claim_discord_ticket(
            channel_id,
            interaction.user.id,
            interaction.user.display_name,
        )
        if not ok:
            await interaction.response.send_message(message, ephemeral=True)
            return

        if ticket:
            await refresh_control_message(interaction.channel, ticket, cfg)
        await interaction.response.send_message(
            f"🙋 **{interaction.user.mention}** has claimed this ticket."
        )
    finally:
        _inflight_channels.discard(channel_id)


async def handle_release_claim(interaction: discord.Interaction) -> None:
    if not interaction.guild or not interaction.channel:
        await interaction.response.send_message("Use this inside a server ticket channel.", ephemeral=True)
        return
    channel_id = interaction.channel.id
    if channel_id in _inflight_channels:
        await interaction.response.send_message("Another action is currently processing on this ticket.", ephemeral=True)
        return

    _inflight_channels.add(channel_id)
    try:
        cfg = await bot_sync.get_ticket_settings()
        rids, is_admin = member_role_ids(interaction.user)
        if not can_user_claim_ticket(rids, is_admin, cfg):
            await interaction.response.send_message("Only authorized staff members can release ticket claims.", ephemeral=True)
            return

        ticket_admin = is_user_ticket_admin(rids, is_admin, cfg)
        ok, message, ticket = await bot_sync.release_discord_ticket_claim(
            channel_id,
            interaction.user.id,
            interaction.user.display_name,
            is_admin=ticket_admin,
        )
        if not ok:
            await interaction.response.send_message(message, ephemeral=True)
            return

        if ticket:
            await refresh_control_message(interaction.channel, ticket, cfg)
        await interaction.response.send_message(
            f"🔓 **{interaction.user.mention}** released the claim on this ticket."
        )
    finally:
        _inflight_channels.discard(channel_id)


async def handle_close_request(interaction: discord.Interaction, delay_key: str, reason: str) -> None:
    if not interaction.guild or not interaction.channel:
        await interaction.response.send_message("Use this inside a server ticket channel.", ephemeral=True)
        return
    channel_id = interaction.channel.id
    if channel_id in _inflight_channels:
        await interaction.response.send_message("Another action is currently processing on this ticket.", ephemeral=True)
        return

    _inflight_channels.add(channel_id)
    try:
        cfg = await bot_sync.get_ticket_settings()
        ticket = await bot_sync.get_ticket_by_channel(channel_id)
        if not ticket:
            await interaction.response.send_message("This channel is not an active Phoenix Order ticket.", ephemeral=True)
            return
        if ticket.get("status") == "closed":
            await interaction.response.send_message("This ticket is already closed.", ephemeral=True)
            return

        rids, is_admin = member_role_ids(interaction.user)
        if not can_user_request_close(interaction.user.id, int(ticket["creator_id"]), rids, is_admin, cfg):
            await interaction.response.send_message(
                "You do not have permission to request closure for this ticket.",
                ephemeral=True,
            )
            return

        avail_delays = cfg.get("available_close_delays") or list(CLOSE_DELAY_MAP.keys())
        if delay_key not in CLOSE_DELAY_MAP or delay_key not in avail_delays:
            allowed_labels = ", ".join(f"`{k}` ({CLOSE_DELAY_MAP[k]['label']})" for k in avail_delays if k in CLOSE_DELAY_MAP)
            await interaction.response.send_message(
                f"Unavailable closure delay `{delay_key}`. Allowed delays: {allowed_labels}",
                ephemeral=True,
            )
            return

        ok, message, updated = await bot_sync.request_discord_ticket_close(
            channel_id,
            interaction.user.id,
            interaction.user.display_name,
            delay_key,
            reason,
        )
        if not ok or not updated:
            await interaction.response.send_message(message, ephemeral=True)
            return

        await refresh_control_message(interaction.channel, updated, cfg)
        await interaction.response.send_message(
            embed=build_close_pending_embed(updated),
            view=TicketClosePendingView(),
        )
        try:
            sent_msg = await interaction.original_response()
            await bot_sync.set_ticket_close_message(updated["id"], sent_msg.id)
        except Exception:
            pass
    finally:
        _inflight_channels.discard(channel_id)


async def handle_cancel_close(interaction: discord.Interaction) -> None:
    if not interaction.guild or not interaction.channel:
        await interaction.response.send_message("Use this inside a server ticket channel.", ephemeral=True)
        return
    channel_id = interaction.channel.id
    if channel_id in _inflight_channels:
        await interaction.response.send_message("Another action is currently processing on this ticket.", ephemeral=True)
        return

    _inflight_channels.add(channel_id)
    try:
        cfg = await bot_sync.get_ticket_settings()
        ticket = await bot_sync.get_ticket_by_channel(channel_id)
        if not ticket:
            await interaction.response.send_message("This channel is not an active Phoenix Order ticket.", ephemeral=True)
            return

        rids, is_admin = member_role_ids(interaction.user)
        if not can_user_cancel_close(interaction.user.id, int(ticket["creator_id"]), rids, is_admin, cfg):
            await interaction.response.send_message(
                "Only the ticket owner or authorized staff can cancel a pending closure.",
                ephemeral=True,
            )
            return

        ok, message, updated = await bot_sync.cancel_discord_ticket_close(
            channel_id,
            interaction.user.id,
            interaction.user.display_name,
        )
        if not ok or not updated:
            await interaction.response.send_message(message, ephemeral=True)
            return

        await refresh_control_message(interaction.channel, updated, cfg)
        if interaction.message:
            try:
                cancelled_embed = discord.Embed(
                    title="↩️ Ticket Closure Cancelled",
                    description=f"Pending closure was cancelled by {interaction.user.mention}. The ticket remains open.",
                    color=discord.Color.green(),
                    timestamp=datetime.now(timezone.utc),
                )
                await interaction.response.edit_message(embed=cancelled_embed, view=None)
                return
            except (discord.HTTPException, discord.Forbidden):
                pass
        await interaction.response.send_message(
            f"↩️ Pending ticket closure cancelled by {interaction.user.mention}. This ticket remains open."
        )
    finally:
        _inflight_channels.discard(channel_id)


async def handle_close_now(interaction: discord.Interaction) -> None:
    """Immediately save the ticket transcript, log to Discord, and delete the ticket channel without waiting."""
    if not interaction.guild or not interaction.channel:
        await interaction.response.send_message("Use this inside a server ticket channel.", ephemeral=True)
        return
    channel_id = interaction.channel.id
    if channel_id in _inflight_channels:
        await interaction.response.send_message("Another action is currently processing on this ticket.", ephemeral=True)
        return

    _inflight_channels.add(channel_id)
    try:
        cfg = await bot_sync.get_ticket_settings()
        ticket = await bot_sync.get_ticket_by_channel(channel_id)
        if not ticket:
            await interaction.response.send_message("This channel is not an active Phoenix Order ticket.", ephemeral=True)
            return
        if ticket.get("status") == "closed":
            await interaction.response.send_message("This ticket is already closed.", ephemeral=True)
            return

        rids, is_admin = member_role_ids(interaction.user)
        if not can_user_request_close(interaction.user.id, int(ticket["creator_id"]), rids, is_admin, cfg):
            await interaction.response.send_message(
                "You do not have permission to close this ticket.",
                ephemeral=True,
            )
            return

        try:
            await interaction.response.send_message(
                f"🔒 **Closing ticket immediately** requested by {interaction.user.mention}. Archiving transcript and deleting channel…",
            )
        except Exception:
            pass
    finally:
        _inflight_channels.discard(channel_id)

    ok = await archive_and_close_ticket(
        guild=interaction.guild,
        ticket=ticket,
        cfg=cfg,
        closed_by_user=interaction.user,
    )
    if not ok:
        try:
            await interaction.channel.send("⚠️ Failed to safely save ticket transcript. Channel was NOT deleted.")
        except Exception:
            pass


async def handle_notes_thread(interaction: discord.Interaction) -> None:
    if not interaction.guild or not isinstance(interaction.channel, discord.TextChannel):
        await interaction.response.send_message("Use this command inside a ticket text channel.", ephemeral=True)
        return
    channel: discord.TextChannel = interaction.channel
    cfg = await bot_sync.get_ticket_settings()
    rids, is_admin = member_role_ids(interaction.user)
    if not is_user_ticket_staff(rids, is_admin, cfg):
        await interaction.response.send_message("Only authorized staff members can access private ticket notes.", ephemeral=True)
        return
    if not cfg.get("notes_thread_enabled", True):
        await interaction.response.send_message("Private staff notes threads are disabled in Ticket Settings.", ephemeral=True)
        return

    ticket = await bot_sync.get_ticket_by_channel(channel.id)
    if not ticket:
        await interaction.response.send_message("This channel is not an active Phoenix Order ticket.", ephemeral=True)
        return
    if ticket.get("status") == "closed":
        await interaction.response.send_message("This ticket is closed.", ephemeral=True)
        return

    await interaction.response.defer(thinking=True, ephemeral=True)

    existing_thread_id = ticket.get("notes_thread_id")
    thread: discord.Thread | None = None
    if existing_thread_id and str(existing_thread_id).isdigit():
        tid = int(existing_thread_id)
        thread = channel.get_thread(tid) or interaction.guild.get_thread(tid)
        if thread is None:
            try:
                fetched = await interaction.guild.fetch_channel(tid)
                if isinstance(fetched, discord.Thread):
                    thread = fetched
            except (discord.NotFound, discord.Forbidden, discord.HTTPException):
                thread = None

    if thread is not None:
        try:
            await thread.add_user(interaction.user)
        except (discord.Forbidden, discord.HTTPException):
            pass
        await interaction.followup.send(
            f"🔒 Private staff notes thread is ready: {thread.mention}",
            ephemeral=True,
        )
        return

    thread_name = format_notes_thread_name(
        cfg.get("notes_thread_name_format") or "staff-notes-{id}",
        int(ticket["ticket_number"]),
        str(ticket.get("type_key") or "ticket"),
    )
    try:
        thread = await channel.create_thread(
            name=thread_name,
            type=discord.ChannelType.private_thread,
            invitable=False,
            reason=f"Private staff notes for {ticket['ticket_code']} opened by {interaction.user}",
        )
    except (discord.Forbidden, discord.HTTPException) as exc:
        await interaction.followup.send(f"Could not create private staff notes thread: {exc}", ephemeral=True)
        return

    await bot_sync.set_ticket_notes_thread(
        channel.id,
        thread.id,
        interaction.user.id,
        interaction.user.display_name,
    )
    try:
        await send_ticket_notes_created_log(
            guild=interaction.guild,
            ticket=ticket,
            staff_user=interaction.user,
            thread=thread,
            channel=channel,
            cfg=cfg,
        )
    except Exception:
        logger.exception("Could not send ticket notes created log for ticket %s", ticket["id"])
    try:
        await thread.add_user(interaction.user)
        await thread.send(
            f"🔒 **Private Staff Notes — `{ticket['ticket_code']}`**\n"
            f"Opened by {interaction.user.mention}. Messages in this private thread are visible only to staff and website administrators."
        )
    except (discord.Forbidden, discord.HTTPException):
        pass

    await interaction.followup.send(
        f"🔒 Created private staff notes thread: {thread.mention}",
        ephemeral=True,
    )


async def post_ticket_panel_to_channel(
    guild: discord.Guild,
    channel_id: int | None = None,
) -> tuple[discord.TextChannel, discord.Message]:
    cfg = await bot_sync.get_ticket_settings()
    target_id = channel_id or (int(cfg["panel_channel_id"]) if is_valid_snowflake(cfg.get("panel_channel_id")) else None)
    if not target_id:
        raise RuntimeError("No valid ticket panel channel ID is configured.")
    channel = guild.get_channel(target_id)
    if channel is None:
        channel = await guild.fetch_channel(target_id)
    if not isinstance(channel, discord.TextChannel):
        raise RuntimeError(f"Channel {target_id} is not a server text channel.")

    embed = build_ticket_panel_embed(cfg)
    view = TicketPanelView(cfg)
    message = await channel.send(embed=embed, view=view)
    await bot_sync.save_ticket_panel_message(channel.id, message.id)
    return channel, message


# ---------------------------------------------------------------------------
# /ticket Slash Command Group
# ---------------------------------------------------------------------------
ticket_group = app_commands.Group(name="ticket", description="Phoenix Order Discord ticket commands")

PRIORITY_CHOICES = [app_commands.Choice(name=p, value=p) for p in ALL_PRIORITIES]
CLOSE_DELAY_CHOICES = [
    app_commands.Choice(name=info["label"], value=key)
    for key, info in CLOSE_DELAY_MAP.items()
]


@ticket_group.command(name="panel", description="Post the Phoenix Order ticket creation dropdown panel.")
@app_commands.describe(channel="Optional channel to post the ticket panel in (defaults to configured panel channel).")
@app_commands.guild_only()
async def ticket_panel_cmd(
    interaction: discord.Interaction,
    channel: discord.TextChannel | None = None,
) -> None:
    if not interaction.guild:
        await interaction.response.send_message("Use this command inside the server.", ephemeral=True)
        return
    cfg = await bot_sync.get_ticket_settings()
    rids, is_admin = member_role_ids(interaction.user)
    if not is_user_ticket_admin(rids, is_admin, cfg) and not can_user_manage_ticket(rids, is_admin, cfg):
        await interaction.response.send_message(
            "Only authorized administrators or ticket staff can post the ticket panel.",
            ephemeral=True,
        )
        return

    await interaction.response.defer(thinking=True, ephemeral=True)
    try:
        target_ch, _ = await post_ticket_panel_to_channel(
            interaction.guild,
            channel.id if channel else None,
        )
    except Exception as exc:
        await interaction.followup.send(f"Could not post ticket panel: {exc}", ephemeral=True)
        return

    await interaction.followup.send(
        f"Ticket creation panel posted in {target_ch.mention}.",
        ephemeral=True,
    )


@ticket_group.command(name="claim", description="Assign yourself as the claimer for this ticket.")
@app_commands.guild_only()
async def ticket_claim_cmd(interaction: discord.Interaction) -> None:
    await handle_claim_ticket(interaction)


@ticket_group.command(name="claim-release", description="Release the current claim on this ticket.")
@app_commands.guild_only()
async def ticket_claim_release_cmd(interaction: discord.Interaction) -> None:
    await handle_release_claim(interaction)


@ticket_group.command(name="add", description="Grant a member access to this ticket channel.")
@app_commands.describe(member="The server member to add to this ticket.")
@app_commands.guild_only()
async def ticket_add_cmd(interaction: discord.Interaction, member: discord.Member) -> None:
    if not interaction.guild or not isinstance(interaction.channel, discord.TextChannel):
        await interaction.response.send_message("Use this command inside a ticket text channel.", ephemeral=True)
        return
    cfg = await bot_sync.get_ticket_settings()
    rids, is_admin = member_role_ids(interaction.user)
    if not can_user_manage_ticket(rids, is_admin, cfg):
        await interaction.response.send_message("Only authorized staff can add members to tickets.", ephemeral=True)
        return
    if member.bot:
        await interaction.response.send_message("Bots cannot be added to tickets with `/ticket add`.", ephemeral=True)
        return

    ticket = await bot_sync.get_ticket_by_channel(interaction.channel.id)
    if not ticket:
        await interaction.response.send_message("This channel is not an active Phoenix Order ticket.", ephemeral=True)
        return
    if ticket.get("status") == "closed":
        await interaction.response.send_message("This ticket is closed.", ephemeral=True)
        return

    try:
        await interaction.channel.set_permissions(
            member,
            view_channel=True,
            send_messages=True,
            read_message_history=True,
            attach_files=True,
            embed_links=True,
            reason=f"Added to {ticket['ticket_code']} by {interaction.user}",
        )
    except (discord.Forbidden, discord.HTTPException) as exc:
        await interaction.response.send_message(f"Could not update channel permissions: {exc}", ephemeral=True)
        return

    ok, msg, _ = await bot_sync.record_ticket_member_added(
        interaction.channel.id,
        interaction.user.id,
        interaction.user.display_name,
        member.id,
        member.display_name,
    )
    if not ok:
        await interaction.response.send_message(msg, ephemeral=True)
        return

    await interaction.response.send_message(
        f"➕ {member.mention} was added to this ticket by {interaction.user.mention}."
    )


@ticket_group.command(name="remove", description="Safely remove a member's access from this ticket channel.")
@app_commands.describe(member="The member to remove from this ticket.")
@app_commands.guild_only()
async def ticket_remove_cmd(interaction: discord.Interaction, member: discord.Member) -> None:
    if not interaction.guild or not isinstance(interaction.channel, discord.TextChannel):
        await interaction.response.send_message("Use this command inside a ticket text channel.", ephemeral=True)
        return
    cfg = await bot_sync.get_ticket_settings()
    rids, is_admin = member_role_ids(interaction.user)
    if not can_user_manage_ticket(rids, is_admin, cfg):
        await interaction.response.send_message("Only authorized staff can remove members from tickets.", ephemeral=True)
        return

    ticket = await bot_sync.get_ticket_by_channel(interaction.channel.id)
    if not ticket:
        await interaction.response.send_message("This channel is not an active Phoenix Order ticket.", ephemeral=True)
        return
    if ticket.get("status") == "closed":
        await interaction.response.send_message("This ticket is closed.", ephemeral=True)
        return

    if int(member.id) == int(ticket["creator_id"]):
        await interaction.response.send_message("You cannot remove the ticket owner from their own ticket.", ephemeral=True)
        return
    if interaction.guild.me and member.id == interaction.guild.me.id:
        await interaction.response.send_message("You cannot remove the bot from the ticket channel.", ephemeral=True)
        return
    target_rids, target_is_admin = member_role_ids(member)
    if is_user_ticket_staff(target_rids, target_is_admin, cfg):
        await interaction.response.send_message("You cannot remove an authorized staff member from a ticket.", ephemeral=True)
        return

    try:
        await interaction.channel.set_permissions(
            member,
            overwrite=None,
            reason=f"Removed from {ticket['ticket_code']} by {interaction.user}",
        )
    except (discord.Forbidden, discord.HTTPException) as exc:
        await interaction.response.send_message(f"Could not update channel permissions: {exc}", ephemeral=True)
        return

    ok, msg, _ = await bot_sync.record_ticket_member_removed(
        interaction.channel.id,
        interaction.user.id,
        interaction.user.display_name,
        member.id,
        member.display_name,
    )
    if not ok:
        await interaction.response.send_message(msg, ephemeral=True)
        return

    await interaction.response.send_message(
        f"➖ {member.mention}'s access to this ticket was removed by {interaction.user.mention}."
    )


@ticket_group.command(name="set-priority", description="Set the priority level for this ticket.")
@app_commands.describe(priority="Select Low, Medium, High, or Critical priority.")
@app_commands.choices(priority=PRIORITY_CHOICES)
@app_commands.guild_only()
async def ticket_set_priority_cmd(
    interaction: discord.Interaction,
    priority: app_commands.Choice[str],
) -> None:
    if not interaction.guild or not interaction.channel:
        await interaction.response.send_message("Use this command inside a ticket channel.", ephemeral=True)
        return
    cfg = await bot_sync.get_ticket_settings()
    rids, is_admin = member_role_ids(interaction.user)
    if not can_user_manage_ticket(rids, is_admin, cfg):
        await interaction.response.send_message("Only authorized staff can change ticket priority.", ephemeral=True)
        return

    avail = cfg.get("available_priorities") or ALL_PRIORITIES
    if priority.value not in avail:
        await interaction.response.send_message(
            f"Priority **{priority.value}** is not enabled in Ticket Settings. Available: {', '.join(avail)}.",
            ephemeral=True,
        )
        return

    ok, message, updated = await bot_sync.set_discord_ticket_priority(
        interaction.channel.id,
        interaction.user.id,
        interaction.user.display_name,
        priority.value,
    )
    if not ok or not updated:
        await interaction.response.send_message(message, ephemeral=True)
        return

    await refresh_control_message(interaction.channel, updated, cfg)
    badge = PRIORITY_BADGES.get(priority.value, priority.value)
    await interaction.response.send_message(
        f"📌 Ticket priority set to **{badge}** by {interaction.user.mention}."
    )


@ticket_group.command(name="close-request", description="Request ticket closure after a selected delay.")
@app_commands.describe(
    delay="How long to wait before archiving the transcript and deleting the channel.",
    reason="Reason for closing this ticket.",
)
@app_commands.choices(delay=CLOSE_DELAY_CHOICES)
@app_commands.guild_only()
async def ticket_close_request_cmd(
    interaction: discord.Interaction,
    delay: app_commands.Choice[str],
    reason: app_commands.Range[str, 3, 500],
) -> None:
    await handle_close_request(interaction, delay.value, reason)


@ticket_group.command(name="close-cancel", description="Cancel a pending ticket closure timer.")
@app_commands.guild_only()
async def ticket_close_cancel_cmd(interaction: discord.Interaction) -> None:
    await handle_cancel_close(interaction)


@ticket_group.command(name="close-now", description="Immediately archive and close this ticket without waiting for a delay.")
@app_commands.guild_only()
async def ticket_close_now_cmd(interaction: discord.Interaction) -> None:
    await handle_close_now(interaction)


@ticket_group.command(name="notes", description="Create or open the private staff-only notes thread for this ticket.")
@app_commands.guild_only()
async def ticket_notes_cmd(interaction: discord.Interaction) -> None:
    await handle_notes_thread(interaction)


# ---------------------------------------------------------------------------
# Transcript Archiver & Safe Channel Deletion
# ---------------------------------------------------------------------------
def serialize_discord_message(msg: discord.Message, staff_ids_or_roles: set[int], include_attachments: bool = True) -> dict:
    author = msg.author
    author_roles = {int(r.id) for r in getattr(author, "roles", []) if not getattr(r, "is_default", lambda: False)()}
    is_staff = bool(author_roles & staff_ids_or_roles)
    attachments = []
    if include_attachments:
        for att in getattr(msg, "attachments", []) or []:
            attachments.append(
                {
                    "id": str(getattr(att, "id", "")),
                    "filename": str(getattr(att, "filename", "attachment")),
                    "url": str(getattr(att, "url", "")),
                    "proxy_url": str(getattr(att, "proxy_url", getattr(att, "url", ""))),
                    "size": int(getattr(att, "size", 0) or 0),
                    "content_type": getattr(att, "content_type", None),
                }
            )
    embeds_summary = []
    for emb in getattr(msg, "embeds", []) or []:
        if getattr(emb, "title", None) or getattr(emb, "description", None):
            embeds_summary.append(
                {
                    "title": getattr(emb, "title", None),
                    "description": (getattr(emb, "description", None) or "")[:500],
                }
            )
    created_at = getattr(msg, "created_at", None) or datetime.now(timezone.utc)
    edited_at = getattr(msg, "edited_at", None)
    avatar_url = str(author.display_avatar.url) if getattr(author, "display_avatar", None) else None
    return {
        "id": str(msg.id),
        "author_id": str(author.id),
        "author_name": getattr(author, "name", str(author)),
        "author_display_name": getattr(author, "display_name", getattr(author, "name", str(author))),
        "author_avatar": avatar_url,
        "is_bot": bool(getattr(author, "bot", False)),
        "is_staff": is_staff,
        "content": msg.content or "",
        "attachments": attachments,
        "embeds": embeds_summary,
        "created_at": created_at.isoformat(),
        "edited_at": edited_at.isoformat() if edited_at else None,
    }


def format_ticket_duration(delta_seconds: float | int) -> str:
    total_sec = max(0, int(delta_seconds))
    days, rem = divmod(total_sec, 86400)
    hours, rem = divmod(rem, 3600)
    minutes, seconds = divmod(rem, 60)
    parts: list[str] = []
    if days > 0:
        parts.append(f"{days}d")
    if hours > 0 or days > 0:
        parts.append(f"{hours}h")
    if minutes > 0 or hours > 0 or days > 0:
        parts.append(f"{minutes}m")
    parts.append(f"{seconds}s")
    return " ".join(parts)


def parse_ticket_datetime(val: object) -> datetime:
    if isinstance(val, datetime):
        return val if val.tzinfo is not None else val.replace(tzinfo=timezone.utc)
    if isinstance(val, str):
        try:
            dt = datetime.fromisoformat(val.replace("Z", "+00:00"))
            return dt if dt.tzinfo is not None else dt.replace(tzinfo=timezone.utc)
        except Exception:
            pass
    return datetime.now(timezone.utc)


async def send_ticket_opened_log(
    guild: discord.Guild,
    ticket: dict,
    creator: discord.Member | discord.User,
    channel: discord.TextChannel,
    cfg: dict,
) -> None:
    log_ch_id = cfg.get("log_channel_opened_id")
    if not log_ch_id or not str(log_ch_id).isdigit():
        return
    log_ch = guild.get_channel(int(log_ch_id))
    if log_ch is None:
        try:
            fetched = await guild.fetch_channel(int(log_ch_id))
            if hasattr(fetched, "send"):
                log_ch = fetched
        except (discord.NotFound, discord.Forbidden, discord.HTTPException):
            return
    if not hasattr(log_ch, "send"):
        return

    created_dt = parse_ticket_datetime(ticket.get("created_at"))
    unix = int(created_dt.timestamp())
    embed = discord.Embed(
        title=f"🎫 Ticket Opened — #{ticket.get('ticket_number')}",
        description=f"A new ticket has been opened by {creator.mention}.",
        color=discord.Color.from_rgb(34, 197, 94),
        timestamp=created_dt,
    )
    embed.add_field(name="Ticket", value=f"`#{ticket.get('ticket_number')}` ({ticket.get('ticket_code')})", inline=True)
    embed.add_field(name="Category", value=str(ticket.get("type_name") or "Ticket"), inline=True)
    embed.add_field(name="Priority", value=str(ticket.get("priority") or "Medium"), inline=True)
    embed.add_field(name="Opened By", value=f"{creator.mention} (`{creator.display_name}` • ID: `{creator.id}`)", inline=True)
    embed.add_field(name="Ticket Channel", value=f"{channel.mention} (`#{channel.name}`)", inline=True)
    embed.add_field(name="Opened At", value=f"<t:{unix}:F> (<t:{unix}:R>)", inline=True)
    embed.set_footer(text="Phoenix Order Ticket System")
    try:
        await log_ch.send(embed=embed)
    except Exception:
        logger.exception("Failed to send ticket opened embed to channel %s", log_ch_id)


async def send_ticket_notes_created_log(
    guild: discord.Guild,
    ticket: dict,
    staff_user: discord.Member | discord.User,
    thread: discord.Thread,
    channel: discord.TextChannel | None,
    cfg: dict,
) -> None:
    log_ch_id = cfg.get("log_channel_notes_id")
    if not log_ch_id or not str(log_ch_id).isdigit():
        return
    log_ch = guild.get_channel(int(log_ch_id))
    if log_ch is None:
        try:
            fetched = await guild.fetch_channel(int(log_ch_id))
            if hasattr(fetched, "send"):
                log_ch = fetched
        except (discord.NotFound, discord.Forbidden, discord.HTTPException):
            return
    if not hasattr(log_ch, "send"):
        return

    now = datetime.now(timezone.utc)
    unix = int(now.timestamp())
    channel_mention = channel.mention if channel else f"`#{ticket.get('channel_name')}`"
    embed = discord.Embed(
        title=f"📝 Ticket Notes Created — #{ticket.get('ticket_number')}",
        description=f"A private staff notes thread was opened for ticket **{ticket.get('ticket_code')}**.",
        color=discord.Color.from_rgb(245, 158, 11),
        timestamp=now,
    )
    embed.add_field(name="Ticket", value=f"`#{ticket.get('ticket_number')}` ({ticket.get('ticket_code')})", inline=True)
    embed.add_field(name="Category", value=str(ticket.get("type_name") or "Ticket"), inline=True)
    embed.add_field(name="Created By", value=f"{staff_user.mention} (`{staff_user.display_name}` • ID: `{staff_user.id}`)", inline=True)
    embed.add_field(name="Ticket Channel", value=channel_mention, inline=True)
    embed.add_field(name="Notes Thread", value=f"{thread.mention} (`#{thread.name}`)", inline=True)
    embed.add_field(name="Created At", value=f"<t:{unix}:F> (<t:{unix}:R>)", inline=True)
    embed.set_footer(text="Phoenix Order Staff Notes • Thread created (messages inside are private)")
    try:
        await log_ch.send(embed=embed)
    except Exception:
        logger.exception("Failed to send ticket notes created embed to channel %s", log_ch_id)


async def send_ticket_closed_log(
    guild: discord.Guild,
    ticket: dict,
    closed_by_id: int | None,
    closed_by_name: str | None,
    cfg: dict,
) -> None:
    log_ch_id = cfg.get("log_channel_closed_id") or cfg.get("transcript_log_channel_id")
    if not log_ch_id or not str(log_ch_id).isdigit():
        return
    log_ch = guild.get_channel(int(log_ch_id))
    if log_ch is None:
        try:
            fetched = await guild.fetch_channel(int(log_ch_id))
            if hasattr(fetched, "send"):
                log_ch = fetched
        except (discord.NotFound, discord.Forbidden, discord.HTTPException):
            return
    if not hasattr(log_ch, "send"):
        return

    now = datetime.now(timezone.utc)
    created_dt = parse_ticket_datetime(ticket.get("created_at"))
    duration_sec = (now - created_dt).total_seconds()
    duration_str = format_ticket_duration(duration_sec)

    created_unix = int(created_dt.timestamp())
    closed_unix = int(now.timestamp())

    creator_id = ticket.get("creator_id")
    creator_name = ticket.get("creator_name") or "Member"
    owner_str = f"<@{creator_id}> (`{creator_name}`)" if creator_id else f"`{creator_name}`"

    claim_id = ticket.get("claimed_by_discord_id") or ticket.get("claimed_by_id")
    claim_name = ticket.get("claimed_by_name")
    if claim_id:
        claimed_str = f"<@{claim_id}> (`{claim_name}`)"
    else:
        claimed_str = "*Unclaimed*"

    added_members = ticket.get("added_members") or []
    if added_members and isinstance(added_members, list):
        added_parts = [f"<@{m.get('id')}> (`{m.get('name') or m.get('id')}`)" for m in added_members if isinstance(m, dict) and m.get("id")]
        added_str = ", ".join(added_parts) if added_parts else "None"
    else:
        added_str = "None"

    if closed_by_id:
        closed_by_str = f"<@{closed_by_id}> (`{closed_by_name or closed_by_id}`)"
    else:
        closed_by_str = f"`{closed_by_name or 'Closure Timer'}`"

    reason_str = str(ticket.get("close_reason") or "Closed via staff request / timer expired")

    embed = discord.Embed(
        title=f"🔒 Ticket Closed — #{ticket.get('ticket_number')}",
        description=f"Ticket **{ticket.get('ticket_code')}** has been closed and archived.",
        color=discord.Color.from_rgb(239, 68, 68),
        timestamp=now,
    )
    embed.add_field(name="Ticket", value=f"`#{ticket.get('ticket_number')}` ({ticket.get('ticket_code')})", inline=True)
    embed.add_field(name="Category", value=str(ticket.get("type_name") or "Ticket"), inline=True)
    embed.add_field(name="Time Open", value=f"⏱️ `{duration_str}`", inline=True)
    embed.add_field(name="Closed By", value=closed_by_str, inline=True)
    embed.add_field(name="Ticket Owner", value=owner_str, inline=True)
    embed.add_field(name="Claimed By", value=claimed_str, inline=True)
    embed.add_field(name="Additional Members", value=added_str, inline=False)
    embed.add_field(name="Closure Reason", value=reason_str[:1000], inline=False)
    embed.add_field(name="Opened At", value=f"<t:{created_unix}:F>", inline=True)
    embed.add_field(name="Closed At", value=f"<t:{closed_unix}:F>", inline=True)
    embed.set_footer(text="Phoenix Order Ticket System • Transcript archived to database")
    try:
        await log_ch.send(embed=embed)
    except Exception:
        logger.exception("Failed to send ticket closed embed to channel %s", log_ch_id)


async def collect_channel_transcript(
    guild: discord.Guild,
    channel: discord.TextChannel | None,
    ticket: dict,
    cfg: dict,
) -> tuple[list[dict], list[dict]]:
    """Fetch all conversation messages and separated private staff notes for a ticket.
    Raises an exception if reading channel history fails so the caller never deletes a channel with an incomplete transcript.
    """
    staff_roles = all_staff_role_ids(cfg)
    include_att = bool(cfg.get("transcript_include_attachments", True))
    include_notes = bool(cfg.get("transcript_include_staff_notes", True))

    messages: list[dict] = []
    if channel is not None:
        async for msg in channel.history(limit=None, oldest_first=True):
            messages.append(serialize_discord_message(msg, staff_roles, include_attachments=include_att))

    staff_notes: list[dict] = []
    notes_thread_id = ticket.get("notes_thread_id")
    if include_notes and notes_thread_id and str(notes_thread_id).isdigit():
        tid = int(notes_thread_id)
        thread = (channel.get_thread(tid) if channel else None) or guild.get_thread(tid)
        if thread is None:
            try:
                fetched = await guild.fetch_channel(tid)
                if isinstance(fetched, discord.Thread):
                    thread = fetched
            except discord.NotFound:
                thread = None
        if thread is not None:
            async for nmsg in thread.history(limit=None, oldest_first=True):
                staff_notes.append(serialize_discord_message(nmsg, staff_roles, include_attachments=include_att))

    return messages, staff_notes


async def archive_and_close_ticket(
    guild: discord.Guild,
    ticket: dict,
    cfg: dict | None = None,
    closed_by_user: discord.Member | discord.User | None = None,
) -> bool:
    """Save the full transcript to the database, verify it is committed, send Discord log, and ONLY THEN delete the Discord channel."""
    ticket_id = int(ticket["id"])
    raw_channel_id = ticket.get("channel_id")
    channel_id = int(raw_channel_id) if raw_channel_id and str(raw_channel_id).isdigit() else None

    if channel_id and channel_id in _inflight_channels:
        return False
    if channel_id:
        _inflight_channels.add(channel_id)

    try:
        cfg = cfg or await bot_sync.get_ticket_settings()
        channel: discord.TextChannel | None = None
        if channel_id:
            ch = guild.get_channel(channel_id)
            if ch is None:
                try:
                    ch = await guild.fetch_channel(channel_id)
                except discord.NotFound:
                    ch = None
            if isinstance(ch, discord.TextChannel):
                channel = ch

        # Step 1: Collect full message history and separated private staff notes
        messages, staff_notes = await collect_channel_transcript(guild, channel, ticket, cfg)

        # Step 2: Persist transcript to DB and verify commit BEFORE touching the Discord channel
        if closed_by_user is not None:
            close_actor_id = int(closed_by_user.id)
            close_actor_name = getattr(closed_by_user, "display_name", str(closed_by_user))
        else:
            close_actor_id = int(ticket["close_requested_by_id"]) if ticket.get("close_requested_by_id") else None
            close_actor_name = ticket.get("close_requested_by_name") or "Closure Timer"

        saved = await bot_sync.save_ticket_transcript_and_close(
            ticket_id=ticket_id,
            messages=messages,
            staff_notes_messages=staff_notes,
            closed_by_id=close_actor_id,
            closed_by_name=close_actor_name,
        )
        if not saved:
            await bot_sync.record_ticket_close_error(
                ticket_id,
                "Transcript verification failed after commit; channel deletion aborted to prevent data loss.",
            )
            return False

        # Step 3: Send ticket closed log to configured Discord channel
        try:
            await send_ticket_closed_log(
                guild=guild,
                ticket=ticket,
                closed_by_id=close_actor_id,
                closed_by_name=close_actor_name,
                cfg=cfg,
            )
        except Exception:
            logger.exception("Could not post closed ticket log to Discord for ticket %s", ticket_id)

        # Step 4: Only after transcript_saved == True is verified in DB, delete the Discord channel
        if channel is not None:
            await channel.delete(
                reason=f"Ticket {ticket.get('ticket_code')} closed by {close_actor_name} — transcript saved ({len(messages)} messages)"
            )
        return True
    except Exception as exc:
        logger.exception("Failed to archive and close ticket %s (%s)", ticket.get("ticket_code"), ticket_id)
        try:
            await bot_sync.record_ticket_close_error(ticket_id, str(exc))
        except Exception:
            logger.exception("Could not record close error for ticket %s", ticket_id)
        return False
    finally:
        if channel_id:
            _inflight_channels.discard(channel_id)


async def process_due_ticket_closures(guild: discord.Guild) -> int:
    """Process all tickets whose closure timer has expired. Safe across restarts."""
    due = await bot_sync.due_ticket_closures()
    if not due:
        return 0
    cfg = await bot_sync.get_ticket_settings()
    closed_count = 0
    for ticket in due:
        if await archive_and_close_ticket(guild, ticket, cfg):
            closed_count += 1
    return closed_count

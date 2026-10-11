"""Database bridge used only by the Discord bot; it never contains web credentials."""
import secrets
from datetime import datetime, timedelta, timezone
from sqlalchemy import func, select, text, update
from .db import SessionLocal
from .game_alerts import CHANNEL_FIELDS, GAME_ALERT_MAX_AGE
from .permissions import granted_by_discord, rank_number, rank_position
from .models import Announcement, ActionStatus, AuditLog, Blacklist, CustomMeeting, DiscordRole, GameAlert, Loa, ManagedAction, Member, PayoutPayment, PayoutRound, Rank, Setting, TempPartyGrant, Wheel


def member_payload(member) -> dict:
    return {
        "discord_id": member.id, "username": member.name, "display_name": member.display_name,
        "avatar_url": str(member.display_avatar.url), "joined_at": member.joined_at,
        "left_at": None, "is_online": str(member.status) != "offline", "status": str(member.status),
        "discord_roles": [role.id for role in member.roles if not role.is_default()],
    }


async def upsert_member(member) -> None:
    values = member_payload(member)
    async with SessionLocal() as db:
        record = await db.get(Member, member.id)
        if record:
            for key, value in values.items(): setattr(record, key, value)
        else: db.add(Member(**values))
        await db.commit()


async def sync_roles(guild) -> None:
    """Mirror Discord role metadata; Discord remains the source of truth."""
    async with SessionLocal() as db:
        for role in guild.roles:
            if role.is_default():
                continue
            record = await db.get(DiscordRole, role.id)
            values = {"name": role.name, "position": role.position, "color": role.color.value, "managed": role.managed, "permissions": role.permissions.value}
            if record:
                for key, value in values.items(): setattr(record, key, value)
            else:
                db.add(DiscordRole(discord_role_id=role.id, **values))
        await sync_auto_ranks(db, guild)
        await db.commit()


MUTINY_DISCORD_ROLES: dict[int, tuple[str, int]] = {
    1558914146249220167: ("Trial Moderator", 21),
    1558914202746495088: ("Moderator", 22),
    1558914208048091136: ("Senior Moderator", 23),
    1558914210761805884: ("Admin", 24),
    1558914213680775288: ("Senior Admin", 25),
    1558914241141014548: ("Head Admin", 26),
}


async def sync_auto_ranks(db, guild) -> None:
    """Roles named like "Eternal Flame 『I" or Mutiny Staff roles become ranks automatically.

    A new rank gets a suggested position (from the numeral) and suggested
    permissions (from the role's Discord permissions). Ranks that already
    exist keep whatever staff configured; only the name follows Discord.
    """
    matched: set[int] = set()
    for role in guild.roles:
        if role.id in MUTINY_DISCORD_ROLES:
            matched.add(role.id)
            default_name, default_pos = MUTINY_DISCORD_ROLES[role.id]
            rank = await db.scalar(select(Rank).where(Rank.discord_role_id == role.id))
            if rank:
                rank.name = role.name or default_name
                perms = set(rank.permissions or [])
                if "mutiny.staff" not in perms:
                    rank.permissions = sorted(perms | {"mutiny.staff"})
                rank.active = True
                continue
            pos = default_pos
            while await db.scalar(select(Rank).where(Rank.position == pos)):
                pos += 1
            db.add(Rank(discord_role_id=role.id, name=role.name or default_name, position=pos, staff_access=False, permissions=["mutiny.staff"], active=True, auto=True))
            await db.flush()
            continue

        number = rank_number(role.name)
        if number is None:
            continue
        matched.add(role.id)
        rank = await db.scalar(select(Rank).where(Rank.discord_role_id == role.id))
        if rank:
            rank.name = role.name  # everything else stays as staff configured it, including "active"
            continue
        position = rank_position(number)
        if await db.scalar(select(Rank).where(Rank.position == position)):
            continue  # position taken by a configured rank; staff can set this one with /configurerank
        suggested = sorted(granted_by_discord([role.permissions.value]))
        db.add(Rank(discord_role_id=role.id, name=role.name, position=position, staff_access=bool(suggested), permissions=suggested, active=True, auto=True))
        await db.flush()
    for rank in (await db.scalars(select(Rank).where(Rank.auto.is_(True), Rank.active.is_(True)))).all():
        if rank.discord_role_id not in matched:
            rank.active = False


async def mark_left(member_id: int, kicked_by: int | None = None, reason: str | None = None) -> None:
    async with SessionLocal() as db:
        record = await db.get(Member, member_id)
        if record: record.left_at = datetime.now(timezone.utc)
        db.add(AuditLog(action="member_kicked" if kicked_by else "member_left", actor_id=kicked_by, target_id=member_id, old_value=None, new_value=None, reason=reason))
        await db.commit()


async def log(action: str, actor_id: int | None, target_id: int | None, reason: str | None, old=None, new=None) -> None:
    async with SessionLocal() as db:
        db.add(AuditLog(action=action, actor_id=actor_id, target_id=target_id, reason=reason, old_value=old, new_value=new))
        await db.commit()


async def record_base_info(info: dict, actor_id: int, command: str, operation: str, previous: dict | None = None, error: str | None = None) -> None:
    """Persist the bot's base embed state and command diagnostics for staff UI."""
    async with SessionLocal() as db:
        setting = await db.get(Setting, "base_info")
        if operation != "failed":
            if setting is None:
                db.add(Setting(key="base_info", value=info))
            else:
                setting.value = info
        event = {"command": command, "operation": operation, "channel_id": info.get("channel_id"), "message_id": info.get("message_id"), "updated_by": info.get("updated_by"), "updated_at": info.get("updated_at"), "error": error}
        db.add(AuditLog(action="base_command" if command == "/base" else "base_updated", actor_id=actor_id, target_id=None, old_value=previous, new_value={"info": info, "diagnostics": event}, reason=error or f"Executed {command}"))
        await db.commit()


async def saved_base_message() -> tuple[int | None, int | None]:
    """(channel_id, message_id) of the last base embed; survives the bot container losing its JSON state."""
    async with SessionLocal() as db:
        setting = await db.get(Setting, "base_info")
    value = setting.value if setting else {}
    return value.get("channel_id"), value.get("message_id")


async def pending_actions() -> list[ManagedAction]:
    async with SessionLocal() as db:
        rows = (await db.scalars(select(ManagedAction).where(ManagedAction.status == ActionStatus.pending).order_by(ManagedAction.id).with_for_update(skip_locked=True).limit(20))).all()
        for row in rows: row.status = ActionStatus.processing
        await db.commit()
        return [{"id":x.id,"action":x.action,"actor_id":x.actor_id,"target_id":x.target_id,"payload":x.payload} for x in rows]


async def finish_action(action_id: int, error: str | None = None, result: dict | None = None) -> None:
    async with SessionLocal() as db:
        row = await db.get(ManagedAction, action_id)
        if row:
            row.status = ActionStatus.failed if error else ActionStatus.completed
            row.error = error
            if result is not None:
                row.payload = {**(row.payload or {}), "result": result}
            row.completed_at = datetime.now(timezone.utc)
            if error:
                db.add(AuditLog(action=f"{row.action}_failed",actor_id=row.actor_id,target_id=row.target_id,old_value=None,new_value={"action_id":row.id,"payload":row.payload,"error":error},reason=error))
        await db.commit()


async def pending_audits() -> list[dict]:
    async with SessionLocal() as db:
        rows=(await db.scalars(select(AuditLog).where(AuditLog.discord_status.in_(["pending","sending"]),AuditLog.discord_attempts<5).order_by(AuditLog.id).with_for_update(skip_locked=True).limit(25))).all()
        result=[]
        for row in rows:
            row.discord_status="sending"
            row.discord_attempts+=1
            result.append({"id":row.id,"reference":row.reference,"action":row.action,"actor_id":row.actor_id,"target_id":row.target_id,"old":row.old_value,"new":row.new_value,"reason":row.reason,"attempts":row.discord_attempts})
        await db.commit()
        return result


async def finish_audit(audit_id: int, message_id: int | None = None, error: str | None = None) -> None:
    async with SessionLocal() as db:
        row=await db.get(AuditLog,audit_id)
        if row:
            row.discord_message_id=message_id
            row.discord_error=error
            row.discord_status="sent" if not error else ("failed" if row.discord_attempts>=5 else "pending")
        await db.commit()


async def record_loa(member_id: int, reason: str, starts_at: datetime | None, ends_at: datetime, actor_id: int | None = None, channel_id: int | None = None, message_id: int | None = None) -> None:
    async with SessionLocal() as db:
        db.add(Loa(member_id=member_id, reason=reason, starts_at=starts_at, ends_at=ends_at, active=True, channel_id=channel_id, message_id=message_id))
        db.add(AuditLog(action="loa_started", actor_id=actor_id or member_id, target_id=member_id, old_value=None, new_value={"starts_at":starts_at.isoformat() if starts_at else None,"ends_at": ends_at.isoformat()}, reason=reason))
        await db.commit()


async def end_expired_loas(now: datetime | None = None) -> list[int]:
    """Close LOA records whose end date has passed; returns the member IDs whose LOA ended."""
    now = now or datetime.now(timezone.utc)
    async with SessionLocal() as db:
        rows = (await db.scalars(select(Loa).where(Loa.active.is_(True), Loa.ends_at <= now))).all()
        for row in rows:
            row.active = False
            db.add(AuditLog(action="loa_ended", actor_id=None, target_id=row.member_id, old_value={"active": True}, new_value={"active": False, "ends_at": row.ends_at.isoformat()}, reason="LOA expired"))
        await db.commit()
        return [row.member_id for row in rows]


async def record_temp_party(member_id: int, reason: str, expires_at: datetime, actor_id: int) -> int:
    async with SessionLocal() as db:
        grant = TempPartyGrant(member_id=member_id, reason=reason, expires_at=expires_at, granted_by=actor_id, active=True)
        db.add(grant)
        db.add(AuditLog(action="temp_party_granted", actor_id=actor_id, target_id=member_id, old_value=None, new_value={"expires_at": expires_at.isoformat()}, reason=reason))
        await db.commit()
        return grant.id


async def expired_temp_party(now: datetime | None = None) -> list[dict]:
    now = now or datetime.now(timezone.utc)
    async with SessionLocal() as db:
        rows = (await db.scalars(select(TempPartyGrant).where(TempPartyGrant.active.is_(True), TempPartyGrant.expires_at <= now))).all()
        return [{"id": r.id, "member_id": r.member_id} for r in rows]


async def end_temp_party(grant_id: int, actor_id: int | None, reason: str) -> None:
    async with SessionLocal() as db:
        row = await db.get(TempPartyGrant, grant_id)
        if not row or not row.active:
            return
        row.active, row.ended_at, row.ended_by = False, datetime.now(timezone.utc), actor_id
        db.add(AuditLog(action="temp_party_removed", actor_id=actor_id, target_id=row.member_id, old_value={"active": True}, new_value={"active": False, "expires_at": row.expires_at.isoformat()}, reason=reason))
        await db.commit()


async def record_blacklist(public_id: str, steam_id64: str, in_game_name: str | None, reason: str, actor_id: int, snapshot: dict, channel_id: int | None = None, message_id: int | None = None) -> None:
    async with SessionLocal() as db:
        db.add(Blacklist(public_id=public_id, steam_id64=steam_id64, in_game_name=in_game_name, reason=reason, created_by=actor_id, steam_snapshot=snapshot, channel_id=channel_id, message_id=message_id))
        db.add(AuditLog(action="blacklist_added", actor_id=actor_id, target_id=None, old_value=None, new_value={"blacklist_id": public_id, "steam_id64": steam_id64}, reason=reason))
        await db.commit()


async def allocate_blacklist_id() -> str:
    """Reserve a durable blacklist number that survives bot container rebuilds."""
    async with SessionLocal() as db:
        # A transaction-scoped PostgreSQL lock prevents simultaneous slash and
        # website requests from reserving the same public ID.
        await db.execute(text("SELECT pg_advisory_xact_lock(1516016433)"))
        setting = await db.get(Setting, "blacklist_sequence")
        existing = (await db.scalars(select(Blacklist.public_id))).all()
        highest = max(
            (int(value.rsplit("-", 1)[-1]) for value in existing if value.rsplit("-", 1)[-1].isdigit()),
            default=0,
        )
        configured = int((setting.value or {}).get("next_id", 1)) if setting else 1
        current = max(configured, highest + 1)
        if setting is None:
            db.add(Setting(key="blacklist_sequence", value={"next_id": current + 1}))
        else:
            setting.value = {"next_id": current + 1}
        await db.commit()
        return f"PO-BL-{current:04d}"


async def configure_rank(role_id: int, name: str, position: int, staff_access: bool, permissions: list[str], actor_id: int) -> None:
    async with SessionLocal() as db:
        rank = await db.scalar(select(Rank).where(Rank.discord_role_id == role_id))
        if not rank:
            rank = Rank(discord_role_id=role_id, name=name, position=position, staff_access=staff_access, permissions=permissions)
            db.add(rank)
        else:
            rank.name, rank.position, rank.staff_access, rank.permissions, rank.active = name, position, staff_access, permissions, True
        db.add(AuditLog(action="rank_configured", actor_id=actor_id, target_id=None, old_value=None, new_value={"role_id":role_id,"position":position}, reason=None))
        await db.commit()


async def create_wheel(names: list[str], title: str, source: str, actor_id: int | None) -> str:
    """Save a giveaway wheel and return its public ID for the /wheel/<id> link."""
    async with SessionLocal() as db:
        wheel_id = secrets.token_urlsafe(6)
        db.add(Wheel(id=wheel_id, title=title[:200], names=names, source=source, created_by=actor_id))
        await db.commit()
        return wheel_id


async def sync_voice_channels(guild) -> None:
    """Mirror who is in each voice channel so the Giveaway page can load them."""
    channels = [
        {"id": str(channel.id), "name": channel.name,
         "members": [{"id": str(m.id), "name": m.display_name} for m in channel.members if not m.bot]}
        for channel in sorted(guild.voice_channels + guild.stage_channels, key=lambda c: c.position)
    ]
    value = {"channels": channels, "updated_at": datetime.now(timezone.utc).isoformat()}
    async with SessionLocal() as db:
        setting = await db.get(Setting, "voice_channels")
        if setting is None:
            db.add(Setting(key="voice_channels", value=value))
        else:
            setting.value = value
        await db.commit()


async def import_blacklists(records: list[dict], actor_id: int) -> dict:
    """Upsert blacklist records parsed from the Discord blacklist channel.

    Records with a Blacklist ID match on it; older posts without one match on
    their source message, so re-syncing never duplicates them. Posts without a
    valid SteamID64, or for a SteamID64 that is already blacklisted, are skipped.
    """
    added = updated = skipped = 0
    for record in records:
        submitted_by = record.pop("submitted_by", None)
        async with SessionLocal() as db:
            row = None
            if record["public_id"]:
                row = await db.scalar(select(Blacklist).where(Blacklist.public_id == record["public_id"]))
            if row is None:
                row = await db.scalar(select(Blacklist).where(Blacklist.message_id == record["message_id"]))
            if row is not None:
                changed = False
                for key in ("reason", "active", "in_game_name", "steam_snapshot"):
                    if record.get(key) and getattr(row, key) != record[key]:
                        setattr(row, key, record[key])
                        changed = True
                updated += changed
                await db.commit()
                continue
            if not record["steam_id64"] or await db.scalar(select(Blacklist).where(Blacklist.steam_id64 == record["steam_id64"], Blacklist.active.is_(True))):
                skipped += 1
                continue
            if submitted_by:
                member = await db.scalar(select(Member).where(func.lower(Member.username) == submitted_by.lower()))
                if member:
                    record["created_by"] = member.discord_id
                record["steam_snapshot"] = {**record["steam_snapshot"], "submitted_by": submitted_by}
        record["public_id"] = record["public_id"] or await allocate_blacklist_id()
        async with SessionLocal() as db:
            db.add(Blacklist(**record))
            await db.commit()
        added += 1
    result = {"found": len(records), "added": added, "updated": updated, "skipped": skipped}
    await log("blacklist_synced", actor_id, None, f"Blacklist synced from Discord: {added} added, {updated} updated, {skipped} skipped", new=result)
    return result


async def claim_meeting_reminder(meeting_date: str) -> bool:
    """Mark the reminder for `meeting_date` as sent. False if it was already claimed (no double DMs)."""
    async with SessionLocal() as db:
        await db.execute(text("SELECT pg_advisory_xact_lock(1516016434)"))
        setting = await db.get(Setting, "meeting_reminder")
        if setting and (setting.value or {}).get("last_sent") == meeting_date:
            return False
        if setting is None:
            db.add(Setting(key="meeting_reminder", value={"last_sent": meeting_date}))
        else:
            setting.value = {"last_sent": meeting_date}
        await db.commit()
        return True


async def meeting_config() -> dict:
    """Weekly meeting schedule saved in Command Center -> Settings (empty = env defaults)."""
    async with SessionLocal() as db:
        setting = await db.get(Setting, "meeting_config")
        return dict(setting.value or {}) if setting else {}


async def staff_role_ids() -> set[int]:
    """Discord role IDs of active ranks with staff access (the 'officers' audience)."""
    async with SessionLocal() as db:
        return set((await db.scalars(select(Rank.discord_role_id).where(Rank.active.is_(True), Rank.staff_access.is_(True)))).all())


async def claim_custom_meeting_reminders(now: datetime, minutes: int) -> list[dict]:
    """Atomically mark custom meetings starting within `minutes` as reminded and return them (no double DMs)."""
    async with SessionLocal() as db:
        rows = (await db.execute(
            update(CustomMeeting)
            .where(CustomMeeting.reminder_sent.is_(False), CustomMeeting.scheduled_at > now, CustomMeeting.scheduled_at <= now + timedelta(minutes=minutes))
            .values(reminder_sent=True)
            .returning(CustomMeeting.id, CustomMeeting.title, CustomMeeting.scheduled_at, CustomMeeting.audience))).all()
        await db.commit()
        return [dict(r._mapping) for r in rows]


async def channel_overrides() -> dict:
    """Channel IDs saved in Command Center → Settings, keyed like the bot config fields."""
    async with SessionLocal() as db:
        setting = await db.get(Setting, "channel_overrides")
        return dict(setting.value or {}) if setting else {}


async def publish_channel_state(defaults: dict, guild) -> None:
    """Tell the website the bot's built-in channel defaults and the server's text channels."""
    channels = [
        {"id": str(c.id), "name": c.name, "category": c.category.name if c.category else None, "position": c.position}
        for c in sorted(guild.text_channels, key=lambda c: (c.category.position if c.category else -1, c.position))
    ] if guild else []
    async with SessionLocal() as db:
        for key, value in (("channel_defaults", {k: str(v) if v else None for k, v in defaults.items()}),
                           ("guild_text_channels", {"channels": channels, "updated_at": datetime.now(timezone.utc).isoformat()})):
            setting = await db.get(Setting, key)
            if setting is None:
                db.add(Setting(key=key, value=value))
            else:
                setting.value = value
        await db.commit()


async def announcement_for_post(announcement_id: int) -> dict | None:
    async with SessionLocal() as db:
        row = await db.get(Announcement, announcement_id)
        if not row:
            return None
        return {"id": row.id, "title": row.title, "body": row.body, "kind": row.kind, "published": row.published, "posts": dict(row.discord_posts or {}), "mentions": row.mentions or {}}


async def save_announcement_post(announcement_id: int, channel_key: str, channel_id: int, message_ids: list[int], edited: bool, actor_id: int, channel_label: str) -> None:
    async with SessionLocal() as db:
        row = await db.get(Announcement, announcement_id)
        if not row:
            return
        posts = {k: v for k, v in (row.discord_posts or {}).items() if isinstance(v, dict)}
        posts[channel_key] = {"channel_id": str(channel_id), "message_ids": [str(m) for m in message_ids]}
        row.discord_posts = posts
        db.add(AuditLog(action="announcement_posted", actor_id=actor_id, target_id=None, old_value=None,
                        new_value={"title": row.title, "channel": channel_label, "messages": len(message_ids), "edited": edited},
                        reason=f"{'Updated' if edited else 'Posted'} in Discord: {channel_label}"))
        await db.commit()


async def pending_game_alerts() -> list[dict]:
    """Alerts members reported that are not in Discord yet. Stale ones are skipped: a late alarm is noise."""
    async with SessionLocal() as db:
        fresh = datetime.now(timezone.utc) - GAME_ALERT_MAX_AGE
        rows = (await db.scalars(select(GameAlert).where(GameAlert.kind.in_(list(CHANNEL_FIELDS)), GameAlert.posted_at.is_(None), GameAlert.attempts < 3, GameAlert.created_at >= fresh)
                                 .order_by(GameAlert.id).with_for_update(skip_locked=True).limit(20))).all()
        result = []
        for row in rows:
            row.attempts += 1
            result.append({"id": row.id, "kind": row.kind, "details": row.details, "reporters": list(row.reporters), "created_at": row.created_at})
        await db.commit()
        return result


async def claim_payout_reports() -> list[dict]:
    """Rounds whose entries changed. The dirty flag is cleared here and the report is rebuilt from the database,
    so the next edit always carries every entry; a change made meanwhile sets the flag again."""
    async with SessionLocal() as db:
        rounds = (await db.scalars(select(PayoutRound).where(PayoutRound.report_dirty.is_(True)).order_by(PayoutRound.id).with_for_update(skip_locked=True).limit(10))).all()
        result = []
        for rnd in rounds:
            rnd.report_dirty = False
            pays = (await db.scalars(select(PayoutPayment).where(PayoutPayment.round_id == rnd.id).order_by(PayoutPayment.matched_at, PayoutPayment.id))).all()
            if not pays and not rnd.report_message_id: continue  # nothing was ever posted and nothing to show
            result.append({"id": rnd.id, "member_id": rnd.member_id, "message_id": rnd.report_message_id, "closed": rnd.closed_at is not None,
                           "entries": [{"name": p.payer_name, "amount": p.amount, "tax": p.tax, "kind": p.kind} for p in pays]})
        await db.commit()
        return result


async def reflag_payout_report(round_id: int) -> None:
    """A Discord write failed after the claim cleared the flag: mark dirty so the next loop retries."""
    async with SessionLocal() as db:
        await db.execute(update(PayoutRound).where(PayoutRound.id == round_id).values(report_dirty=True))
        await db.commit()


async def set_payout_report_message(round_id: int, message_id: int) -> None:
    async with SessionLocal() as db:
        rnd = await db.get(PayoutRound, round_id)
        if rnd: rnd.report_message_id = message_id
        await db.commit()


async def finish_game_alert(alert_id: int, channel_id: int | None = None, message_id: int | None = None, error: str | None = None) -> None:
    async with SessionLocal() as db:
        row = await db.get(GameAlert, alert_id)
        if row:
            row.error = error
            if not error:
                row.posted_at, row.channel_id, row.message_id = datetime.now(timezone.utc), channel_id, message_id
        await db.commit()

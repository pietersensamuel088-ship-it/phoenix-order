"""Mutiny DarkRP console log parser & player database ingestion engine.

Extracts in-game player events from Garry's Mod console logs:
- Joins & Leaves / Timeouts
- Kills, Deaths & Suicides
- DarkRP Job changes
- DarkRP RPName changes (explicit log evidence)
- DarkRP Arrests & Jail releases
- Handcuffs & Uncuffing
- Bank Robberies
"""
import hashlib
import re
from datetime import datetime, timedelta, timezone
from typing import Any
from sqlalchemy import select, func, or_
from sqlalchemy.ext.asyncio import AsyncSession

from .models import Player, PlayerEvent, PlayerNameHistory


# Regex patterns for player log lines
RX_JOIN = re.compile(r"^Player\s+(.+?)\s+has joined the game$")
RX_LEAVE = re.compile(r"^Player\s+(.+?)\s+left the game(?:\s*\((.*)\))?$")
RX_KILL = re.compile(r"^(?:\^\d)?(.+?)\s+killed\s+(.+?)\s+using\s+(\S+)$")
RX_DEATH = re.compile(r"^(?:\^\d)?(.+?)\s+was killed by\s+(\S+)$")
RX_SUICIDE = re.compile(r"^(?:\^\d)?(.+?)\s+suicided!$")
RX_JOB = re.compile(r"^\[DarkRP\]\s+(.+?)\s+has been made a\s+(.+?)!$")
RX_RPNAME = re.compile(r"^\[DarkRP\]\s+(.+?)\s+changed their RPName to:\s*(.+)$")
RX_ARREST = re.compile(r"^\[DarkRP\]\s+(.+?)\s+has been arrested by\s+(.+?)!$")
RX_RELEASE = re.compile(r"^\[DarkRP\]\s+(.+?)\s+has been released from jail!$")
RX_CUFF = re.compile(r"^\[Cuffs\]\s+(.+?)\s+has handcuffed\s+(.+?)\s+with\s+(.+)$")
RX_UNCUFF = re.compile(r"^\[Cuffs\]\s+(.+?)\s+has un-handcuffed\s+(.+)$")
RX_BANK = re.compile(r"^(?:\{blue\s+)?MUTINY Bank\s*\|\s*\}?\s*(?:\{yellow\s+)?(.+?)\}?\s*has started robbing the bank!?$")


def clean_player_name(raw: str) -> str:
    """Clean color codes and wrappers from in-game names."""
    if not raw:
        return ""
    s = raw.strip()
    s = re.sub(r"^\{[a-zA-Z0-9_-]+\s+", "", s)
    s = s.rstrip("}").strip()
    s = re.sub(r"^\^\d+", "", s).strip()
    return s


def normalize_name(name: str) -> str:
    """Lowercase normalized name for case-insensitive lookup."""
    return clean_player_name(name).casefold().strip()


def parse_player_line(line: str) -> dict[str, Any] | None:
    """Parse a single console log line for player activity."""
    raw = line.strip()
    if not raw:
        return None

    # 1. Joins
    if m := RX_JOIN.match(raw):
        pname = clean_player_name(m.group(1))
        if pname:
            return {
                "event_type": "join",
                "player_name": pname,
                "target_name": None,
                "weapon": None,
                "details": {},
                "raw_line": raw,
            }

    # 2. Leaves / Timeouts
    if m := RX_LEAVE.match(raw):
        pname = clean_player_name(m.group(1))
        reason = (m.group(2) or "").strip()
        is_timeout = "timed out" in reason.lower()
        if pname:
            return {
                "event_type": "timeout" if is_timeout else "leave",
                "player_name": pname,
                "target_name": None,
                "weapon": None,
                "details": {"reason": reason} if reason else {},
                "raw_line": raw,
            }

    # 3. Kills
    if m := RX_KILL.match(raw):
        killer = clean_player_name(m.group(1))
        victim = clean_player_name(m.group(2))
        weapon = m.group(3).strip()
        if killer and victim:
            return {
                "event_type": "kill",
                "player_name": killer,
                "target_name": victim,
                "weapon": weapon,
                "details": {},
                "raw_line": raw,
            }

    # 4. Deaths by environmental / props
    if m := RX_DEATH.match(raw):
        victim = clean_player_name(m.group(1))
        cause = m.group(2).strip()
        if victim:
            return {
                "event_type": "death",
                "player_name": victim,
                "target_name": None,
                "weapon": cause,
                "details": {"cause": cause},
                "raw_line": raw,
            }

    # 5. Suicides
    if m := RX_SUICIDE.match(raw):
        victim = clean_player_name(m.group(1))
        if victim:
            return {
                "event_type": "suicide",
                "player_name": victim,
                "target_name": None,
                "weapon": "suicide",
                "details": {},
                "raw_line": raw,
            }

    # 6. DarkRP Job changes
    if m := RX_JOB.match(raw):
        pname = clean_player_name(m.group(1))
        job = m.group(2).strip()
        if pname and job:
            return {
                "event_type": "job_change",
                "player_name": pname,
                "target_name": None,
                "weapon": None,
                "details": {"job": job},
                "raw_line": raw,
            }

    # 7. DarkRP RPName changes
    if m := RX_RPNAME.match(raw):
        old_name = clean_player_name(m.group(1))
        new_name = clean_player_name(m.group(2))
        if old_name and new_name:
            return {
                "event_type": "rpname_change",
                "player_name": new_name,
                "target_name": old_name,
                "weapon": None,
                "details": {"old_name": old_name, "new_name": new_name},
                "raw_line": raw,
            }

    # 8. Arrest & Release
    if m := RX_ARREST.match(raw):
        arrested = clean_player_name(m.group(1))
        officer = clean_player_name(m.group(2))
        if arrested:
            return {
                "event_type": "arrest",
                "player_name": arrested,
                "target_name": officer,
                "weapon": None,
                "details": {"officer": officer},
                "raw_line": raw,
            }

    if m := RX_RELEASE.match(raw):
        released = clean_player_name(m.group(1))
        if released:
            return {
                "event_type": "release",
                "player_name": released,
                "target_name": None,
                "weapon": None,
                "details": {},
                "raw_line": raw,
            }

    # 9. Cuffs
    if m := RX_CUFF.match(raw):
        officer = clean_player_name(m.group(1))
        target = clean_player_name(m.group(2))
        cuff_item = m.group(3).strip()
        if officer and target:
            return {
                "event_type": "handcuff",
                "player_name": officer,
                "target_name": target,
                "weapon": cuff_item,
                "details": {"item": cuff_item},
                "raw_line": raw,
            }

    if m := RX_UNCUFF.match(raw):
        officer = clean_player_name(m.group(1))
        target = clean_player_name(m.group(2))
        if officer and target:
            return {
                "event_type": "unhandcuff",
                "player_name": officer,
                "target_name": target,
                "weapon": None,
                "details": {},
                "raw_line": raw,
            }

    # 10. Bank Robbery
    if m := RX_BANK.match(raw):
        robber = clean_player_name(m.group(1))
        if robber:
            return {
                "event_type": "bank_robbery",
                "player_name": robber,
                "target_name": None,
                "weapon": None,
                "details": {},
                "raw_line": raw,
            }

    return None


async def get_or_create_player(db: AsyncSession, name: str, event_time: datetime) -> tuple[Player, bool]:
    """Find player by normalized name or create a new player record."""
    clean = clean_player_name(name)
    norm = normalize_name(clean)
    if not norm:
        raise ValueError("Cannot create player with empty name")

    res = await db.execute(select(Player).where(Player.normalized_name == norm))
    player = res.scalar_one_or_none()
    created = False

    if not player:
        player = Player(
            name=clean,
            normalized_name=norm,
            first_seen_at=event_time,
            last_seen_at=event_time,
            join_count=0,
            leave_count=0,
            timeout_count=0,
            kill_count=0,
            death_count=0,
            suicide_count=0,
            job_change_count=0,
            last_session_status="unknown",
            created_at=event_time,
            updated_at=event_time,
        )
        db.add(player)
        await db.flush()
        created = True
    else:
        # Update capitalization to latest seen if changed
        if player.name != clean and clean:
            player.name = clean
        # Update observed timestamps
        p_last = player.last_seen_at
        if p_last and p_last.tzinfo is None:
            p_last = p_last.replace(tzinfo=timezone.utc)
        if not p_last or event_time > p_last:
            player.last_seen_at = event_time

        p_first = player.first_seen_at
        if p_first and p_first.tzinfo is None:
            p_first = p_first.replace(tzinfo=timezone.utc)
        if not p_first or event_time < p_first:
            player.first_seen_at = event_time

    return player, created


def generate_event_fingerprint(
    event_type: str,
    player_name: str,
    target_name: str | None,
    weapon: str | None,
    event_time: datetime,
    window_seconds: int = 45,
) -> str:
    """Generate a bucketed fingerprint hash to guarantee idempotent deduplication."""
    time_bucket = int(event_time.timestamp() // window_seconds)
    key = f"{event_type}:{normalize_name(player_name)}:{normalize_name(target_name or '')}:{weapon or ''}:{time_bucket}"
    return hashlib.sha256(key.encode("utf-8")).hexdigest()


async def ingest_player_event(
    db: AsyncSession,
    ev: dict[str, Any],
    reporter_id: int | None = None,
    at: datetime | None = None,
) -> dict[str, Any]:
    """Ingest a parsed player event into the permanent database with idempotency."""
    now = datetime.now(timezone.utc)
    event_time = at or now
    if event_time.tzinfo is None:
        event_time = event_time.replace(tzinfo=timezone.utc)

    event_type = ev["event_type"]
    pname = ev["player_name"]
    tname = ev.get("target_name")
    weapon = ev.get("weapon")
    details = ev.get("details") or {}
    raw_line = ev["raw_line"]

    # Deduplication fingerprint
    fp = generate_event_fingerprint(event_type, pname, tname, weapon, event_time)

    # Check for existing event by fingerprint
    existing_fp = await db.scalar(select(PlayerEvent.id).where(PlayerEvent.fingerprint == fp))
    if existing_fp:
        return {"duplicate": True, "event_type": event_type, "player_name": pname}

    # Sliding window deduplication check (within 45s of same event)
    time_window_start = event_time - timedelta(seconds=45)
    time_window_end = event_time + timedelta(seconds=45)
    norm_p = normalize_name(pname)
    norm_t = normalize_name(tname) if tname else None

    window_q = select(PlayerEvent.id).where(
        PlayerEvent.event_type == event_type,
        func.lower(PlayerEvent.player_name) == norm_p,
        PlayerEvent.event_timestamp.between(time_window_start, time_window_end),
    )
    if norm_t:
        window_q = window_q.where(func.lower(PlayerEvent.target_name) == norm_t)
    elif tname is None:
        window_q = window_q.where(PlayerEvent.target_name.is_(None))

    if weapon:
        window_q = window_q.where(PlayerEvent.weapon == weapon)

    existing_window = await db.scalar(window_q.limit(1))
    if existing_window:
        return {"duplicate": True, "event_type": event_type, "player_name": pname}

    # Fetch or create primary player
    player, created_player = await get_or_create_player(db, pname, event_time)

    # Update primary player activity counters
    if event_type == "join":
        player.join_count += 1
        player.last_session_status = "online"
    elif event_type == "leave":
        player.leave_count += 1
        player.last_session_status = "offline"
    elif event_type == "timeout":
        player.timeout_count += 1
        player.last_session_status = "offline"
    elif event_type == "kill":
        player.kill_count += 1
    elif event_type in ("death", "suicide"):
        if event_type == "suicide":
            player.suicide_count += 1
        player.death_count += 1
    elif event_type == "job_change":
        player.job_change_count += 1
        if details.get("job"):
            player.last_job = details["job"]

    # Target player processing (e.g. kill victim, RPName old name)
    target_player = None
    created_target = False
    if tname and event_type == "kill":
        target_player, created_target = await get_or_create_player(db, tname, event_time)
        target_player.death_count += 1

    # RPName change explicit link
    if event_type == "rpname_change":
        old_name = details.get("old_name") or tname
        new_name = details.get("new_name") or pname
        if old_name and new_name:
            # Also ensure old name record exists so staff can query it
            old_p, _ = await get_or_create_player(db, old_name, event_time)
            # Record in player_name_history
            name_hist = PlayerNameHistory(
                player_id=player.id,
                old_name=old_name,
                new_name=new_name,
                change_type="rpname_change",
                confidence="confirmed_by_log",
                raw_line=raw_line,
                recorded_at=event_time,
            )
            db.add(name_hist)

    # Record event
    pe = PlayerEvent(
        player_id=player.id,
        event_type=event_type,
        player_name=player.name,
        target_name=target_player.name if target_player else tname,
        weapon=weapon,
        details=details,
        raw_line=raw_line,
        fingerprint=fp,
        event_timestamp=event_time,
        reporter_id=reporter_id,
        created_at=now,
    )
    db.add(pe)
    await db.flush()

    return {
        "saved": True,
        "event_id": pe.id,
        "event_type": event_type,
        "player_id": player.id,
        "player_name": player.name,
        "created_player": created_player,
        "created_target": created_target,
    }

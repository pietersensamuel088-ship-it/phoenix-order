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

from .models import Member, Player, PlayerEvent, PlayerNameHistory


# Regex patterns for player log lines
RX_JOIN = re.compile(r"^Player\s+(.+?)\s+has joined the game$")
RX_LEAVE = re.compile(r"^Player\s+(.+?)\s+left the game(?:\s*\((.*)\))?$")
RX_KILL = re.compile(r"^(?:\^\d)?(.+?)\s+killed\s+(.+?)\s+using\s+(\S+)$")
RX_DEATH = re.compile(r"^(?:\^\d)?(.+?)\s+was killed by\s+(\S+)$")
RX_SUICIDE = re.compile(r"^(?:\^\d)?(.+?)\s+suicided!$")
RX_JOB = re.compile(r"^\[DarkRP\]\s+(.+?)\s+has been made a\s+(.+?)!$")
RX_RPNAME = re.compile(r"^\[DarkRP\]\s+(.+?)\s+changed their RPName to:\s*(.+)$")
RX_ARREST = re.compile(r"^(?:\[DarkRP\]\s+)?(.+?)\s+has been arrested by\s+(.+?)!?$")
RX_ARREST_YOU = re.compile(r"^You have been arrested by\s+(.+?)\.?$")
RX_RELEASE = re.compile(r"^(?:\[DarkRP\]\s+)?(.+?)\s+has been released from jail!?$")
RX_BAIL = re.compile(r"^You bailed\s+(.+?)\s+out of prison\.?$")
RX_WANTED = re.compile(r"^(?:\{[a-zA-Z0-9_-]+\s+)?(.+?)\s+has made\s+(.+?)\s+wanted,\s*reason:\s*(.+)$")
RX_UNWANTED = re.compile(r"^(?:\[DarkRP\]\s+)?(.+?)\s+is no longer wanted by the Police\.?$")
RX_CUFF = re.compile(r"^\[Cuffs\]\s+(.+?)\s+has handcuffed\s+(.+?)\s+with\s+(.+)$")
RX_UNCUFF = re.compile(r"^\[Cuffs\]\s+(.+?)\s+has un-handcuffed\s+(.+)$")
RX_BANK = re.compile(r"^(?:\{blue\s+)?MUTINY Bank\s*\|\s*\}?\s*(?:\{yellow\s+)?(.+?)\}?\s*has started robbing the bank!?$", re.IGNORECASE)
RX_VAULT = re.compile(r"^(?:The\s+)?bank vault has been (blown open|breached|drilled)!?$", re.IGNORECASE)
RX_PD_RAID = re.compile(r"^(?:\{[a-zA-Z0-9_-]+\s+)?(?:\[PD\s*Raid\]|(?:The\s+)?PD\s+raid|(?:The\s+)?Police\s+Department\s+raid)\s+(?:has\s+)?(?:started|begun)!?\}?$", re.IGNORECASE)
RX_LOCKDOWN_START = re.compile(r"^(?:\[DarkRP\]\s+)?(?:The Mayor has initiated a lockdown|Lockdown has been initiated)(?:,\s*reason:|\s*-\s*|\s*:\s*)(.+)$", re.IGNORECASE)
RX_LOCKDOWN_END = re.compile(r"^(?:\[DarkRP\]\s+)?(?:The\s+)?lockdown has (?:ended|expired|been cancelled)\.?$", re.IGNORECASE)
RX_TURF = re.compile(r"^\[(?:Turf|Territory)\]\s+(.+)$")
RX_CASINO = re.compile(r"^\[Casino\]\s+(.+?)\s+(?:has won|won)\s+(.+)$", re.IGNORECASE)
RX_PLANES = re.compile(r"^\[Planes(?:\s*2)?\]\s+(.+)$", re.IGNORECASE)
RX_BACKROOMS = re.compile(r"^\[Backrooms\]\s+(.+?)\s+escaped(?:\s+in\s+|\s+after\s+)(.+)$", re.IGNORECASE)
RX_PLINKO = re.compile(r"^\[Plinko\]\s+(.+?)\s+(dropped|won)\s+(.+)$", re.IGNORECASE)
RX_SEASONAL = re.compile(r"^\[(?:Halloween|Event|Seasonal)\]\s+(.+)$", re.IGNORECASE)
RX_GPROTECT_PLAYER = re.compile(r"^\[gProtect\]\s+(.+?)\s+(attempted\s+.+)$", re.IGNORECASE)
RX_GPROTECT = re.compile(r"^\[gProtect\]\s+(.+)$")


def detect_afk(raw: str) -> bool:
    """Detect presence of AFK status annotation in raw name or string."""
    return bool(re.search(r"(?i)\b\[afk\]|\(afk\)\b|\[afk\]", raw))


def clean_player_name(raw: str) -> str:
    """Clean color codes, brackets, and AFK status tags from in-game names to preserve canonical identity."""
    if not raw:
        return ""
    s = raw.strip()
    s = re.sub(r"^\{[a-zA-Z0-9_-]+\s+", "", s)
    s = s.rstrip("}").strip()
    s = re.sub(r"^\^\d+", "", s).strip()
    # Strip AFK annotations (e.g. [AFK] Player or Player [AFK])
    s = re.sub(r"(?i)\s*\[afk\]\s*|\s*\(afk\)\s*", " ", s).strip()
    # Normalize extra whitespace
    s = re.sub(r"\s+", " ", s).strip()
    return s


def normalize_name(name: str) -> str:
    """Lowercase normalized name for case-insensitive lookup."""
    return clean_player_name(name).casefold().strip()


def parse_player_line(line: str) -> dict[str, Any] | None:
    """Parse a single console log line for player activity."""
    raw = line.strip()
    if not raw:
        return None

    is_afk = detect_afk(raw)

    # 1. Joins
    if m := RX_JOIN.match(raw):
        pname = clean_player_name(m.group(1))
        if pname:
            details: dict[str, Any] = {"category": "connection"}
            if is_afk:
                details["is_afk"] = True
            return {
                "event_type": "join",
                "player_name": pname,
                "target_name": None,
                "weapon": None,
                "details": details,
                "raw_line": raw,
            }

    # 2. Leaves / Timeouts
    if m := RX_LEAVE.match(raw):
        pname = clean_player_name(m.group(1))
        reason = (m.group(2) or "").strip()
        is_timeout = "timed out" in reason.lower()
        if pname:
            details = {"category": "connection"}
            if reason:
                details["reason"] = reason
            if is_afk:
                details["is_afk"] = True
            return {
                "event_type": "timeout" if is_timeout else "leave",
                "player_name": pname,
                "target_name": None,
                "weapon": None,
                "details": details,
                "raw_line": raw,
            }

    # 3. Kills
    if m := RX_KILL.match(raw):
        killer = clean_player_name(m.group(1))
        victim = clean_player_name(m.group(2))
        weapon = m.group(3).strip()
        if killer and victim:
            details = {"category": "combat"}
            if is_afk:
                details["is_afk"] = True
            return {
                "event_type": "kill",
                "player_name": killer,
                "target_name": victim,
                "weapon": weapon,
                "details": details,
                "raw_line": raw,
            }

    # 4. Deaths by environmental / props
    if m := RX_DEATH.match(raw):
        victim = clean_player_name(m.group(1))
        cause = m.group(2).strip()
        if victim:
            details = {"cause": cause, "category": "combat"}
            if is_afk:
                details["is_afk"] = True
            return {
                "event_type": "death",
                "player_name": victim,
                "target_name": None,
                "weapon": cause,
                "details": details,
                "raw_line": raw,
            }

    # 5. Suicides
    if m := RX_SUICIDE.match(raw):
        victim = clean_player_name(m.group(1))
        if victim:
            details = {"category": "combat"}
            if is_afk:
                details["is_afk"] = True
            return {
                "event_type": "suicide",
                "player_name": victim,
                "target_name": None,
                "weapon": "suicide",
                "details": details,
                "raw_line": raw,
            }

    # 6. DarkRP Job changes
    if m := RX_JOB.match(raw):
        pname = clean_player_name(m.group(1))
        job = m.group(2).strip()
        if pname and job:
            details = {"job": job, "category": "job"}
            if is_afk:
                details["is_afk"] = True
            return {
                "event_type": "job_change",
                "player_name": pname,
                "target_name": None,
                "weapon": None,
                "details": details,
                "raw_line": raw,
            }

    # 7. DarkRP RPName changes
    if m := RX_RPNAME.match(raw):
        old_name = clean_player_name(m.group(1))
        new_name = clean_player_name(m.group(2))
        if old_name and new_name:
            details = {"old_name": old_name, "new_name": new_name, "category": "identity"}
            if is_afk:
                details["is_afk"] = True
            return {
                "event_type": "rpname_change",
                "player_name": new_name,
                "target_name": old_name,
                "weapon": None,
                "details": details,
                "raw_line": raw,
            }

    # 8. Wanted Status
    if m := RX_WANTED.match(raw):
        officer = clean_player_name(m.group(1))
        target = clean_player_name(m.group(2))
        reason = m.group(3).strip()
        if officer and target:
            details = {"officer": officer, "target": target, "reason": reason, "category": "police"}
            if is_afk:
                details["is_afk"] = True
            return {
                "event_type": "wanted",
                "player_name": target,
                "target_name": officer,
                "weapon": None,
                "details": details,
                "raw_line": raw,
            }

    if m := RX_UNWANTED.match(raw):
        pname = clean_player_name(m.group(1))
        if pname:
            details = {"category": "police", "status": "expired"}
            if is_afk:
                details["is_afk"] = True
            return {
                "event_type": "unwanted",
                "player_name": pname,
                "target_name": None,
                "weapon": None,
                "details": details,
                "raw_line": raw,
            }

    # 9. Arrest & Release & Bail
    if m := RX_ARREST_YOU.match(raw):
        officer = clean_player_name(m.group(1))
        details = {"officer": officer, "local_client": True, "unresolved_local_client": True, "category": "police"}
        if is_afk:
            details["is_afk"] = True
        return {
            "event_type": "arrest",
            "player_name": "Local Client",
            "target_name": officer,
            "weapon": None,
            "details": details,
            "raw_line": raw,
        }

    if m := RX_ARREST.match(raw):
        arrested = clean_player_name(m.group(1))
        officer = clean_player_name(m.group(2))
        if arrested and officer:
            details = {"officer": officer, "target": arrested, "category": "police"}
            if is_afk:
                details["is_afk"] = True
            return {
                "event_type": "arrest",
                "player_name": arrested,
                "target_name": officer,
                "weapon": None,
                "details": details,
                "raw_line": raw,
            }

    if m := RX_RELEASE.match(raw):
        released = clean_player_name(m.group(1))
        if released:
            details = {"category": "police"}
            if is_afk:
                details["is_afk"] = True
            return {
                "event_type": "release",
                "player_name": released,
                "target_name": None,
                "weapon": None,
                "details": details,
                "raw_line": raw,
            }

    if m := RX_BAIL.match(raw):
        target = clean_player_name(m.group(1))
        if target:
            details = {"bailed_player": target, "local_client": True, "unresolved_local_client": True, "category": "police"}
            if is_afk:
                details["is_afk"] = True
            return {
                "event_type": "bail",
                "player_name": "Local Client",
                "target_name": target,
                "weapon": None,
                "details": details,
                "raw_line": raw,
            }

    # 10. Cuffs & Restraints
    if m := RX_CUFF.match(raw):
        officer = clean_player_name(m.group(1))
        target = clean_player_name(m.group(2))
        cuff_item = m.group(3).strip()
        if officer and target:
            details = {"item": cuff_item, "restraint_type": cuff_item, "raw_evidence": raw, "category": "restraint"}
            if is_afk:
                details["is_afk"] = True
            return {
                "event_type": "handcuff",
                "player_name": officer,
                "target_name": target,
                "weapon": cuff_item,
                "details": details,
                "raw_line": raw,
            }

    if m := RX_UNCUFF.match(raw):
        officer = clean_player_name(m.group(1))
        target = clean_player_name(m.group(2))
        if officer and target:
            details = {"category": "restraint"}
            if is_afk:
                details["is_afk"] = True
            return {
                "event_type": "unhandcuff",
                "player_name": officer,
                "target_name": target,
                "weapon": None,
                "details": details,
                "raw_line": raw,
            }

    # 11. Bank Robbery & Vault
    if m := RX_BANK.match(raw):
        robber = clean_player_name(m.group(1))
        if robber:
            details = {"category": "server_event"}
            if is_afk:
                details["is_afk"] = True
            return {
                "event_type": "bank_robbery",
                "player_name": robber,
                "target_name": None,
                "weapon": None,
                "details": details,
                "raw_line": raw,
            }

    if m := RX_VAULT.match(raw):
        action = m.group(1).lower()
        return {
            "event_type": "bank_vault",
            "player_name": "Server",
            "target_name": None,
            "weapon": None,
            "details": {"action": action, "category": "server_event"},
            "raw_line": raw,
        }

    # 12. PD Raid
    if m := RX_PD_RAID.match(raw):
        return {
            "event_type": "pd_raid",
            "player_name": "Server",
            "target_name": None,
            "weapon": None,
            "details": {"action": "started", "category": "server_event"},
            "raw_line": raw,
        }

    # 13. Lockdowns
    if m := RX_LOCKDOWN_START.match(raw):
        reason = m.group(1).strip()
        return {
            "event_type": "lockdown_start",
            "player_name": "Server",
            "target_name": None,
            "weapon": None,
            "details": {"reason": reason, "category": "server_event"},
            "raw_line": raw,
        }

    if m := RX_LOCKDOWN_END.match(raw):
        return {
            "event_type": "lockdown_end",
            "player_name": "Server",
            "target_name": None,
            "weapon": None,
            "details": {"category": "server_event"},
            "raw_line": raw,
        }

    # 14. Turf Battles
    if m := RX_TURF.match(raw):
        info = m.group(1).strip()
        return {
            "event_type": "turf_battle",
            "player_name": "Server",
            "target_name": None,
            "weapon": None,
            "details": {"info": info, "category": "server_event"},
            "raw_line": raw,
        }

    # 15. Minigames & Custom Activities
    if m := RX_CASINO.match(raw):
        winner = clean_player_name(m.group(1))
        win_info = m.group(2).strip()
        if winner:
            details = {"winnings": win_info, "category": "activity"}
            if is_afk:
                details["is_afk"] = True
            return {
                "event_type": "casino_win",
                "player_name": winner,
                "target_name": None,
                "weapon": None,
                "details": details,
                "raw_line": raw,
            }

    if m := RX_PLANES.match(raw):
        info = m.group(1).strip()
        return {
            "event_type": "planes",
            "player_name": "Server",
            "target_name": None,
            "weapon": None,
            "details": {"info": info, "category": "activity"},
            "raw_line": raw,
        }

    if m := RX_BACKROOMS.match(raw):
        escaper = clean_player_name(m.group(1))
        time_taken = m.group(2).strip()
        if escaper:
            details = {"escape_time": time_taken, "category": "activity"}
            if is_afk:
                details["is_afk"] = True
            return {
                "event_type": "backrooms",
                "player_name": escaper,
                "target_name": None,
                "weapon": None,
                "details": details,
                "raw_line": raw,
            }

    if m := RX_PLINKO.match(raw):
        pname = clean_player_name(m.group(1))
        action = m.group(2).strip()
        result = m.group(3).strip()
        if pname:
            details = {"action": action, "result": result, "category": "activity"}
            if is_afk:
                details["is_afk"] = True
            return {
                "event_type": "plinko",
                "player_name": pname,
                "target_name": None,
                "weapon": None,
                "details": details,
                "raw_line": raw,
            }

    if m := RX_SEASONAL.match(raw):
        info = m.group(1).strip()
        return {
            "event_type": "seasonal",
            "player_name": "Server",
            "target_name": None,
            "weapon": None,
            "details": {"info": info, "category": "activity"},
            "raw_line": raw,
        }

    # 16. gProtect Warnings
    if m := RX_GPROTECT_PLAYER.match(raw):
        pname = clean_player_name(m.group(1))
        action = m.group(2).strip()
        if pname:
            return {
                "event_type": "gprotect",
                "player_name": pname,
                "target_name": None,
                "weapon": None,
                "details": {"action": action, "category": "warning"},
                "raw_line": raw,
            }

    if m := RX_GPROTECT.match(raw):
        warning = m.group(1).strip()
        return {
            "event_type": "gprotect",
            "player_name": "Server",
            "target_name": None,
            "weapon": None,
            "details": {"warning": warning, "category": "warning"},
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

    # Check if this name is an alias / old name recorded in PlayerNameHistory
    if not player:
        hist_pid = await db.scalar(
            select(PlayerNameHistory.player_id)
            .where(func.lower(PlayerNameHistory.old_name) == norm)
            .order_by(PlayerNameHistory.recorded_at.desc())
            .limit(1)
        )
        if hist_pid:
            player = await db.get(Player, hist_pid)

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

    # If event refers to "Local Client" (e.g. You have been arrested by...), resolve via reporter_id if known
    if pname == "Local Client" and reporter_id:
        reporter_member = await db.get(Member, reporter_id)
        if reporter_member and reporter_member.game_name:
            pname = reporter_member.game_name
            details["unresolved_local_client"] = False
            details["collector_discord_id"] = reporter_id
        else:
            details["unresolved_local_client"] = True
            details["collector_discord_id"] = reporter_id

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

    # Primary player handling: "Server" events do not create a player row
    player = None
    created_player = False
    if pname != "Server":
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

    # Target player processing (e.g. kill victim, arrest officer, RPName old name, bail target)
    target_player = None
    created_target = False
    if tname and tname not in ("Server", "Local Client"):
        target_player, created_target = await get_or_create_player(db, tname, event_time)
        if event_type == "kill":
            target_player.death_count += 1

    # RPName change explicit link
    if event_type == "rpname_change" and player:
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
        player_id=player.id if player else None,
        event_type=event_type,
        player_name=player.name if player else pname,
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
        "player_id": player.id if player else None,
        "player_name": player.name if player else pname,
        "created_player": created_player,
        "created_target": created_target,
    }

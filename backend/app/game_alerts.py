"""Game alerts reported from members' Garry's Mod console logs (Member Panel → Game Alerts).

Several members usually see the same in-game event at once, so reports are merged: the first
report inside a short window is posted to Discord by the bot, later ones only add their reporter.

Kills are only kept when they happen in the minutes after a scanner trip or a territory alert and
involve someone who tripped a scanner or a gang member (by in-game name). They are never posted;
staff see them grouped into raids and turf fights (Command Center → Game Alerts).
"""
import hashlib
import re
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

KINDS = ("scanner", "territory", "turfwar", "payout", "withdrawal", "payment", "kill", "sit", "raid", "turf_won")
# Seconds during which the same event counts as one alert. A sit is a staff keybind press: a double press is one sit.
# A raid alert (a scanner tripper killed a member) posts once per raider per raid.
WINDOWS = {"scanner": 60, "territory": 180, "turfwar": 180, "payout": 15, "withdrawal": 15, "payment": 15, "kill": 10, "sit": 20, "raid": 300, "turf_won": 180}
# Alerts and kills closer together than this belong to the same raid or turf fight.
RAID_GAP = timedelta(minutes=5)
# Events read later from an old console log only have an estimated time (the log has no timestamps), so they merge
# with the same event this far either side. Older than HISTORY_MAX_AGE is dropped. They are never posted.
HISTORY_SLACK = timedelta(minutes=10)
HISTORY_MAX_AGE = timedelta(days=14)
# The bot never posts an alert older than this (it was down, or the post kept failing): a late alarm is noise. Still recorded.
GAME_ALERT_MAX_AGE = timedelta(minutes=5)
HISTORY_NOTE = "Read later from a console log, not posted"
# Bot config field / Command Center channel setting each posted kind goes to (kills are not posted).
CHANNEL_FIELDS = {"scanner": "scanner_alert_channel_id", "territory": "territory_alert_channel_id", "turfwar": "territory_alert_channel_id", "payout": "payout_alert_channel_id",
                  "raid": "raid_alert_channel_id"}

# Substrings the tray app prefilters console.log lines with (case-sensitive); change them and RULES_VERSION changes.
CONSOLE_RULES = [
    "was tripped by", "Your gang territory", "TURF WAR", "won the turf battle", " killed ", "PO_SIT_TAKEN",
    "[Printer]", "[DarkRP] +", "Successfully transferred", "[DarkRP] You gave", "[DarkRP] You have donated",
    "joined the event", "left the event", "Event joins are now", "Thanks for playing", " is on! Type",
    " has joined the game", " left the game", " was killed by ", " suicided!", " has been made a ",
    " changed their RPName to: ", " has been arrested by ", " has been released from jail!", "[Cuffs] ",
    "has started robbing the bank",
]
RULES_VERSION = hashlib.sha256("|".join(CONSOLE_RULES).encode()).hexdigest()[:12]

# Event lines: `{blue MUTINY Events |} {yellow Name} joined the event!` (colour codes optional). Only this prefix counts, so chat can't spoof them.
_EV = r"^(?:\{blue )?MUTINY Events \|\}?\s*"
_NAME = r"(?:\{\w+ )?(.+?)\}?"
EVENT_RX = {
    "event_start": re.compile(_EV + _NAME + r" is on! Type"),
    "event_join": re.compile(_EV + _NAME + r" joined the event!"),
    "event_locked": re.compile(_EV + r"Event joins are now"),
    "event_leave": re.compile(_EV + _NAME + r" left the event"),
    "event_end": re.compile(_EV + _NAME + r" has ended"),
}
EVENT_WINDOW = 30  # seconds: the same event line (the game repeats start announcements) is one row

# Port of parseLine in web/src/member/alerts/engine.ts
SCANNER_RX = re.compile(r"Scanner (\d+) was tripped by (.+?) \((.+?)\)\.?")
TERRITORY_RX = re.compile(r"Your gang territory (.+?) is being captured!")
TURFWAR_RX = re.compile(r"TURF WAR\}?\s+started for\s+(?:\{\w+\s+)?(.+?)(?:\}|[!.]|$)")
TURF_WON_RX = re.compile(r"\|\s*\{\w+\s+([^}]+)\}\s+won the turf battle for\s+\{\w+\s+([^}]+)\}")
PRINTER_RX = re.compile(r"\[Printer\]\s*You withdrew \$(\d+(?:,\d{3})*(?:\.\d+)?)")
BOT_RX = re.compile(r"\[DarkRP\]\s*\+(\d[\d,]*(?:\.\d+)?)\$")
VAULT_RX = re.compile(r"\[DarkRP\] Successfully transferred (\d+(?:,\d+)*) USD to your vault!")
PAYMENT_RX = re.compile(r"\[DarkRP\]\s*You gave\s+(.+?)\s+\$(\d[\d,]*(?:\.\d+)?)")
TIP_RX = re.compile(r"\[DarkRP\]\s*You have donated \$(\d[\d,]*(?:\.\d+)?)\s+to\s+(.+)")
KILL_RX = re.compile(r"^(?:\^\d)?(.+) killed (.+) using (\S+)$")


def clean_name(s: str) -> str:
    """In-game name without its trailing "[TAG]..." (e.g. "Bob [AFK]" -> "Bob"); unchanged when nothing is left before the "["."""
    return s.split("[", 1)[0].strip() or s.strip()


def parse_line(line: str) -> dict | None:
    """One console.log line -> {"kind", "info"} (info as `details` stores it), or None when it is not an event we keep."""
    if line.strip() == "PO_SIT_TAKEN":
        return {"kind": "sit", "info": {}}
    if line.lstrip().startswith(("{blue MUTINY Events", "MUTINY Events")):
        for kind, rx in EVENT_RX.items():
            if m := rx.match(line.strip()):
                who = m[1].strip() if m.groups() else None
                if who == "": return None
                return {"kind": kind, "info": {} if who is None else {"player": clean_name(who)} if kind in ("event_join", "event_leave") else {"name": who}}
        return None
    if m := SCANNER_RX.search(line):
        return {"kind": "scanner", "info": details("scanner", m[1].strip(), m[2].strip() or "(unknown)", m[3].strip(), None, None, 0, False)}
    if m := TERRITORY_RX.search(line):
        return {"kind": "territory", "info": details("territory", None, None, None, m[1].strip() or "(unknown)", None, 0, False)}
    if m := TURFWAR_RX.search(line):
        return {"kind": "turfwar", "info": details("turfwar", None, None, None, m[1].strip() or "(unknown)", None, 0, False)}
    if m := TURF_WON_RX.search(line):
        return {"kind": "turf_won", "info": details("turf_won", None, m[1].strip(), None, m[2].strip(), None, 0, False)}
    if m := PRINTER_RX.search(line):
        amt = int(float(m[1].replace(",", "")))
        if amt > 0: return {"kind": "withdrawal", "info": {"amount": amt, "src": "printer"}}
    if m := BOT_RX.search(line):
        amt = int(float(m[1].replace(",", "")))
        if amt > 0: return {"kind": "withdrawal", "info": {"amount": amt, "src": "bot"}}
    if m := VAULT_RX.search(line):
        amt = int(float(m[1].replace(",", "")))
        if amt > 0: return {"kind": "withdrawal", "info": {"amount": amt, "src": "vault"}}
    if m := PAYMENT_RX.search(line):
        amt = int(float(m[2].replace(",", "")))
        if amt > 0: return {"kind": "payment", "info": {"name": clean_name(m[1]), "amount": amt, "tip": False}}
    if m := TIP_RX.search(line):
        amt = int(float(m[1].replace(",", "")))
        if amt > 0: return {"kind": "payment", "info": {"name": clean_name(m[2].strip().rstrip("!")), "amount": amt, "tip": True}}
    if m := KILL_RX.match(line.strip()):
        return {"kind": "kill", "info": details("kill", None, m[1].strip(), None, None, None, 0, False, m[2].strip(), m[3])}
    return None


def details(kind: str, num: str | None, who: str | None, job: str | None, name: str | None, amount: int | None, tax: float, tip: bool,
            victim: str | None = None, weapon: str | None = None) -> dict:
    """The fields stored for each kind; raises ValueError when a required one is missing."""
    if kind == "sit":
        return {}
    if kind.startswith("event_"):
        return {k: v for k, v in (("name", name), ("player", who)) if v}
    if kind in ("kill", "raid"):
        if not who or not victim: raise ValueError("A kill needs the killer and the victim")
        return {"killer": clean_name(who), "victim": clean_name(victim), "weapon": (weapon or "").strip()}
    if kind == "scanner":
        if not num or not who: raise ValueError("A scanner alert needs the scanner number and who tripped it")
        return {"num": num, "who": clean_name(who), "job": (job or "").strip()}
    if kind in ("territory", "turfwar"):
        if not name: raise ValueError("A territory alert needs the territory name")
        return {"name": name.strip()}
    if kind == "turf_won":
        if not name or not who: raise ValueError("A turf result needs the territory and the winner")
        return {"name": name.strip(), "winner": who.strip()}
    if not name or not amount: raise ValueError("A payout alert needs the player and the amount")
    return {"name": name.strip(), "amount": amount, "tax": tax, "tip": tip}


def dedup_key(kind: str, info: dict, reporter_id: int) -> str:
    """Same key = same in-game event. Payouts, withdrawals, payments, and sits are personal, so only one member's repeats merge."""
    if kind == "sit":
        return f"sit:{reporter_id}"
    if kind.startswith("event_"):
        return f"{kind}:{info.get('player', info.get('name', '')).casefold()}"
    if kind == "raid":
        return f"raid:{info['killer'].casefold()}"
    if kind == "scanner":
        return f"scanner:{info['num']}:{info['who'].casefold()}"
    if kind == "territory":
        return f"territory:{info['name'].casefold()}"
    if kind == "turfwar":
        return f"turfwar:{info['name'].casefold()}"
    if kind == "turf_won":
        return f"turf_won:{info['name'].casefold()}"
    if kind == "kill":
        return f"kill:{info['killer'].casefold()}:{info['victim'].casefold()}:{info['weapon'].casefold()}"
    if kind == "withdrawal":
        return f"withdrawal:{reporter_id}:{info['src']}:{info['amount']}"
    if kind == "payment":
        return f"payment:{reporter_id}:{info['name'].casefold()}:{info['amount']}"
    return f"payout:{reporter_id}:{info['name'].casefold()}:{info['amount']}"


def summary(kind: str, info: dict) -> str:
    if kind == "sit":
        return "Sit taken"
    if kind == "event_start": return f"{info['name']} started"
    if kind == "event_join": return f"{info['player']} joined the event"
    if kind == "event_leave": return f"{info['player']} left the event"
    if kind == "event_locked": return "Joining is now locked"
    if kind == "event_end": return f"{info['name']} ended"
    if kind == "raid":
        return f"RAID: {info['killer']} killed {info['victim']}"
    if kind == "scanner":
        return f"Scanner {info['num']} tripped by {info['who']}" + (f" ({info['job']})" if info.get("job") else "")
    if kind == "territory":
        return f"{info['name']} is being captured"
    if kind == "turfwar":
        return f"Turf war started for {info['name']}"
    if kind == "turf_won":
        return f"{info['winner']} won the turf battle for {info['name']}"
    if kind == "kill":
        return f"{info['killer']} killed {info['victim']}" + (f" using {info['weapon']}" if info.get("weapon") else "")
    if kind == "withdrawal":
        return f"Withdrew ${info['amount']:,} from {info['src']}"
    if kind == "payment":
        return f"Paid {info['name']}: ${info['amount']:,}" + (" (tip)" if info.get("tip") else "")
    tag={"partial":"PARTIAL ","iou":"IOU "}.get(info.get("status"),"")  # manual marks; tray matches have no status = paid
    return f"{tag}Payout to {info['name']}: ${info['amount']:,}" + (f" · {info['tax']:g}% tax" if info.get("tax") else "")


def payout_report(entries: list[dict], closed: bool = False, paid_by: int | None = None, limit: int = 2000) -> str:
    """The one Discord message of a payout round: ansi block, one block per entry, totals. Over the limit the
    oldest entries are dropped from the text ("+N earlier"); totals and the player count still cover all."""
    c = lambda code, text: f"\x1b[{code}m{text}\x1b[0m"
    # Mirrors web discordReport: per person one Paid block (paid+partial summed) then one IOU block;
    # key = casefold, [tags] stripped, trimmed; name and tax = the latest entry's.
    by_person: dict[str, dict] = {}
    for e in entries:
        name = re.sub(r"[`\x00-\x1f]", "", str(e["name"]))
        key = re.sub(r"\[[^\]]*\]", "", name).strip().casefold() or name.strip().casefold()
        slot = by_person.setdefault(key, {})
        slot["name"] = name
        iou_kind = e["kind"] == "iou"
        s = slot.setdefault("iou" if iou_kind else "paid", {"amount": 0, "partial": True})
        s.update(tax=e.get("tax", 0), amount=s["amount"] + e["amount"], partial=s["partial"] and e["kind"] == "partial")
    blocks = []
    for person in by_person.values():
        for slot in ("paid", "iou"):
            if slot not in person: continue
            s = person[slot]; name = person["name"]
            pay = c(35, f"📝 IOU (owed, not paid): ${s['amount']:,}") if slot == "iou" else c(32, f"💵 {'Partial' if s['partial'] else 'Paid'}: ${s['amount']:,}")
            blocks.append("\n".join([c(37, f"👤 {name}"), pay, c(31, f"🏦 Tax: {s['tax']:g}%")]))
    people = len(by_person)
    paid = sum(e["amount"] for e in entries if e["kind"] != "iou")
    iou = sum(e["amount"] for e in entries if e["kind"] == "iou")
    header = c(33, f"💰 PAYOUT REPORT — {people} PLAYER{'' if people == 1 else 'S'}")
    footer = [c(36, "─" * 32), f"\x1b[36m💰 TOTAL PAID: {c(33, f'${paid:,}')}"]
    if iou: footer.append(c(35, f"📝 TOTAL IOU: ${iou:,}"))
    if closed: footer.append(c(33, "🔒 ROUND CLOSED"))
    tail = f"\nPaid by <@{paid_by}>" if paid_by else ""
    for skip in range(len(blocks) + 1):
        parts = [header, *([c(37, f"… +{skip} earlier entr{'y' if skip == 1 else 'ies'}")] if skip else []), *blocks[skip:], "\n".join(footer)]
        text = "```ansi\n" + "\n\n".join(parts) + "\n```" + tail
        if len(text) <= limit: break
    return text


OUTCOMES = {
    "lost": "We got killed",   # only our side lost people
    "defended": "Defended",    # only the other side died
    "fight": "Fight",          # both sides lost someone
    "no_kills": "No kills",
}


def kill_side(killer: str, victim: str, intruders: set[str], members: set[str]) -> str:
    """"lost" = one of ours died, "won" = we killed one of them, "other" = can't tell. Names are casefolded.

    Gang members are known by the in-game names they saved; whoever tripped a scanner is an intruder.
    """
    killer_ours, victim_ours = killer in members, victim in members
    if victim_ours != killer_ours:
        return "lost" if victim_ours else "won"
    if not victim_ours:  # neither is a known member: fall back on who tripped the scanners
        if (killer in intruders) != (victim in intruders):
            return "lost" if killer in intruders else "won"
    return "other"


def fights(events: list[dict], members: frozenset[str] | set[str] = frozenset()) -> list[dict]:
    """Group alerts and the kills around them into fights, newest first.

    `events` are {"kind", "details", "at", "reporters"}; `members` are the gang's casefolded in-game names.
    A scanner trip starts a raid, a territory alert starts a turf fight for that territory; each keeps going
    while its own alerts or kills follow within RAID_GAP. A kill joins the fight that was active most recently.
    """
    result: list[dict] = []
    raid: dict | None = None
    turfs: dict[str, dict] = {}
    active = lambda fight, at: fight is not None and at - fight["end"] <= RAID_GAP
    for event in sorted(events, key=lambda e: e["at"]):
        at, kind, info = event["at"], event["kind"], event["details"]
        if kind == "scanner":
            if not active(raid, at):
                raid = {"type": "raid", "start": at, "end": at, "trips": [], "kills": [], "reporters": []}
                result.append(raid)
            fight = raid
            fight["trips"].append({**info, "at": at})
        elif kind in ("territory", "turfwar"):
            key = info["name"].casefold()
            fight = turfs.get(key)
            if not active(fight, at):
                fight = turfs[key] = {"type": "turf", "territory": info["name"], "start": at, "end": at, "alerts": 0, "war": False, "kills": [], "reporters": []}
                result.append(fight)
            if kind == "turfwar":
                fight["war"] = True
            else:
                fight["alerts"] += 1
        elif kind == "turf_won":
            key = info["name"].casefold()
            fight = turfs.get(key)
            if not fight or at - fight["end"] > timedelta(hours=1):
                continue  # no alert before it, or a stale fight: don't make an empty fight or overwrite an old winner
            fight["winner"] = info["winner"]
            continue  # a late win must not stretch or reopen the fight
        elif kind == "kill":
            candidates = [f for f in (raid, *turfs.values()) if active(f, at)]
            if not candidates:
                continue  # a kill outside any raid or turf fight is not ours to count
            fight = max(candidates, key=lambda f: f["end"])
            fight["kills"].append({**info, "at": at})
        else:
            continue
        fight["end"] = at
        fight["reporters"] += [r for r in event["reporters"] if r not in fight["reporters"]]
    for fight in result:
        intruders: dict[str, str] = {}
        for trip in fight.get("trips", []):
            intruders.setdefault(trip["who"].casefold(), trip["who"])
        fight["intruders"] = list(intruders.values())
        for kill in fight["kills"]:
            kill["side"] = kill_side(kill["killer"].casefold(), kill["victim"].casefold(), set(intruders), members)
        fight["won"] = sum(1 for k in fight["kills"] if k["side"] == "won")
        fight["lost"] = sum(1 for k in fight["kills"] if k["side"] == "lost")
        fight["outcome"] = "fight" if fight["won"] and fight["lost"] else "lost" if fight["lost"] else "defended" if fight["won"] else "no_kills"
    return result[::-1]



# --- weekly counters ------------------------------------------------------------------------
# Per-person alert counts run from Monday 00:00, or from the last reset by an admin if that is later.
# Sits are a personal tool for server staff work (not a gang stat): each person sees and resets only
# their own. Nothing is deleted: raids and turf fights keep their full history.
COUNTER_TZ = ZoneInfo("Africa/Johannesburg")  # the gang's timezone, same as the meeting schedule
COUNTED = ("scanner", "territory", "payout", "kill")


def week_start(now: datetime) -> datetime:
    local = now.astimezone(COUNTER_TZ)
    monday = (local - timedelta(days=local.weekday())).replace(hour=0, minute=0, second=0, microsecond=0)
    return monday.astimezone(timezone.utc)


def event_sessions(rows: list[dict]) -> list[dict]:
    """Group event_log rows ({kind, event_name, player, at}) into sessions, newest first.

    A start opens a session only when none is open (the game repeats it); the first lock sets locked_at;
    an end closes it. Joins, leaves and locks outside a session are dropped.
    """
    sessions: list[dict] = []
    cur: dict | None = None
    for r in sorted(rows, key=lambda r: r["at"]):
        kind, at = r["kind"], r["at"]
        if kind == "event_start":
            if cur is None:
                cur = {"name": r.get("event_name"), "started_at": at, "locked_at": None, "ended_at": None, "joined": [], "left": []}
                sessions.append(cur)
        elif cur is None:
            continue
        elif kind == "event_join":
            cur["joined"].append({"player": r["player"], "at": at})
        elif kind == "event_locked":
            if cur["locked_at"] is None: cur["locked_at"] = at
        elif kind == "event_leave":
            lock = cur["locked_at"]; after = lock is not None and at >= lock
            cur["left"].append({"player": r["player"], "at": at, "after_lock": after, "seconds_after_lock": int((at - lock).total_seconds()) if after else None})
        elif kind == "event_end":
            cur["ended_at"] = at; cur = None
    for s in sessions:
        s["joined_count"] = len(s["joined"])
        s["left_after_lock_count"] = sum(1 for x in s["left"] if x["after_lock"])
    return sessions[::-1]


def counter_start(now: datetime, reset_at: datetime | None) -> datetime:
    start = week_start(now)
    return max(start, reset_at) if reset_at else start


if __name__ == "__main__":
    for a, b in (("Bob [AFK]", "Bob"), ("Bob", "Bob"), ("  Bob [x] y", "Bob"), ("[ABC] Bob", "[ABC] Bob"), ("", ""), ("Bob [", "Bob")):
        assert clean_name(a) == b, (a, clean_name(a), b)
    print("ok")

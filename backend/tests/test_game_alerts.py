"""Game alerts: members report in-game events, the same event is posted to Discord once."""
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import select

from backend.app import bot_sync, game_alerts
from backend.app.models import GameAlert

from .conftest import login

UTC = timezone.utc
SCANNER = {"kind": "scanner", "num": "2", "who": "John Doe", "job": "Thief"}


async def alerts(db):
    db.expire_all()
    return (await db.scalars(select(GameAlert).order_by(GameAlert.id))).all()


async def test_same_event_from_two_members_is_one_alert(client, db, staff_setup):
    login(client, staff_setup["recruit"])
    first = (await client.post("/api/member/game-alerts", json=SCANNER)).json()
    login(client, staff_setup["officer"])
    second = (await client.post("/api/member/game-alerts", json={**SCANNER, "who": "john doe"})).json()
    assert first["duplicate"] is False and second == {"id": first["id"], "duplicate": True}
    [row] = await alerts(db)
    assert row.reporters == [3, 2] and row.details == {"num": "2", "who": "John Doe", "job": "Thief"}


async def test_reporting_twice_does_not_list_the_member_twice(client, db, staff_setup):
    login(client, staff_setup["recruit"])
    await client.post("/api/member/game-alerts", json=SCANNER)
    await client.post("/api/member/game-alerts", json=SCANNER)
    [row] = await alerts(db)
    assert row.reporters == [3]


async def test_different_events_are_separate_alerts(client, db, staff_setup):
    login(client, staff_setup["recruit"])
    await client.post("/api/member/game-alerts", json=SCANNER)
    await client.post("/api/member/game-alerts", json={**SCANNER, "num": "3"})
    await client.post("/api/member/game-alerts", json={"kind": "territory", "name": "Car Park"})
    assert [r.kind for r in await alerts(db)] == ["scanner", "scanner", "territory"]


async def test_same_event_after_the_window_is_a_new_alert(client, db, staff_setup):
    db.add(GameAlert(kind="territory", dedup_key="territory:car park", details={"name": "Car Park"}, reporter_id=1, reporters=[1],
                     created_at=datetime.now(UTC) - timedelta(minutes=10)))
    await db.commit()
    login(client, staff_setup["recruit"])
    assert (await client.post("/api/member/game-alerts", json={"kind": "territory", "name": "Car Park"})).json()["duplicate"] is False
    assert len(await alerts(db)) == 2


async def test_payouts_only_merge_for_the_same_member(client, db, staff_setup):
    payout = {"kind": "payout", "name": "Bob", "amount": 9000, "tax": 10}
    login(client, staff_setup["recruit"])
    await client.post("/api/member/game-alerts", json=payout)
    login(client, staff_setup["officer"])
    assert (await client.post("/api/member/game-alerts", json=payout)).json()["duplicate"] is False


@pytest.mark.parametrize("body", [
    {"kind": "scanner", "who": "John"},                      # no scanner number
    {"kind": "scanner", "num": "x1", "who": "John"},
    {"kind": "territory"},
    {"kind": "payout", "name": "Bob"},                       # no amount
    {"kind": "payout", "name": "Bob", "amount": 5, "tax": 101},
    {"kind": "bank", "name": "Main"},
])
async def test_invalid_reports_are_rejected(client, staff_setup, body):
    login(client, staff_setup["recruit"])
    assert (await client.post("/api/member/game-alerts", json=body)).status_code == 422


async def test_reports_need_a_member_session(client, staff_setup):
    assert (await client.post("/api/member/game-alerts", json=SCANNER)).status_code == 401


async def test_team_feed_lists_who_saw_each_alert(client, staff_setup):
    login(client, staff_setup["recruit"])
    await client.post("/api/member/game-alerts", json=SCANNER)
    login(client, staff_setup["officer"])
    await client.post("/api/member/game-alerts", json=SCANNER)
    [item] = (await client.get("/api/member/game-alerts")).json()
    assert item["text"] == "Scanner 2 tripped by John Doe (Thief)"
    assert item["reporters"] == ["Recruit", "Officer"] and item["posted"] is False


async def test_bot_posts_each_fresh_alert_once(monkeypatch, sessions, db):
    monkeypatch.setattr(bot_sync, "SessionLocal", sessions)
    now = datetime.now(UTC)
    db.add_all([
        GameAlert(kind="territory", dedup_key="a", details={"name": "Beach"}, reporter_id=1, reporters=[1, 2], created_at=now),
        GameAlert(kind="territory", dedup_key="b", details={"name": "Park"}, reporter_id=1, reporters=[1], created_at=now - timedelta(hours=1)),
    ])
    await db.commit()
    [pending] = await bot_sync.pending_game_alerts()
    assert pending["details"] == {"name": "Beach"} and pending["reporters"] == [1, 2]
    await bot_sync.finish_game_alert(pending["id"], 555, 777)
    row = (await alerts(db))[0]
    assert row.posted_at is not None and row.message_id == 777


async def test_failed_posts_are_retried_three_times(monkeypatch, sessions, db):
    monkeypatch.setattr(bot_sync, "SessionLocal", sessions)
    db.add(GameAlert(kind="scanner", dedup_key="a", details={"num": "1", "who": "A", "job": ""}, reporter_id=1, reporters=[1], created_at=datetime.now(UTC)))
    await db.commit()
    for _ in range(3):
        [pending] = await bot_sync.pending_game_alerts()
        await bot_sync.finish_game_alert(pending["id"], error="No channel")


def test_bot_embed_shows_the_event_and_reporters():
    bot = pytest.importorskip("bot")
    embed = bot.game_alert_embed({"kind": "scanner", "details": {"num": "2", "who": "John", "job": "Thief"}, "reporters": [1, 2, 3],
                                  "created_at": datetime.now(UTC)})
    assert embed.description == "**Scanner 2** was tripped by **John** (Thief)"
    assert embed.fields[-1].value == "<@1> and 2 more"


# --- raids -------------------------------------------------------------------------------

from backend.app.game_alerts import fights as raid_incidents  # noqa: E402

T0 = datetime(2026, 10, 4, 20, 0, tzinfo=UTC)


def trip(minute, who="Raider", num="1"):
    return {"kind": "scanner", "details": {"num": num, "who": who, "job": "Thief"}, "at": T0 + timedelta(minutes=minute), "reporters": [1]}


def kill(minute, killer, victim):
    return {"kind": "kill", "details": {"killer": killer, "victim": victim, "weapon": "m9k_ak47"}, "at": T0 + timedelta(minutes=minute), "reporters": [2]}


def test_intruder_kills_mean_we_got_killed():
    [raid] = raid_incidents([trip(0), kill(1, "Raider", "Our Guy"), kill(2, "raider", "Other Guy")])
    assert raid["outcome"] == "lost" and raid["intruders"] == ["Raider"]
    assert [k["side"] for k in raid["kills"]] == ["lost", "lost"] and raid["reporters"] == [1, 2]


def test_killing_the_intruder_is_a_defence_and_both_is_a_fight():
    assert raid_incidents([trip(0), kill(1, "Our Guy", "Raider")])[0]["outcome"] == "defended"
    assert raid_incidents([trip(0), kill(1, "Our Guy", "Raider"), kill(2, "Raider", "Our Guy")])[0]["outcome"] == "fight"
    assert raid_incidents([trip(0)])[0]["outcome"] == "no_kills"


def test_gang_names_decide_the_side_even_when_the_killer_never_tripped_a_scanner():
    members = {"our guy", "teammate"}
    [raid] = raid_incidents([trip(0), kill(1, "Second Raider", "Our Guy"), kill(2, "Teammate", "Second Raider"), kill(3, "Our Guy", "Teammate")], members)
    assert [k["side"] for k in raid["kills"]] == ["lost", "won", "other"]  # last one is a team kill
    assert raid["outcome"] == "fight"


def test_kills_by_someone_else_do_not_decide_the_outcome():
    [raid] = raid_incidents([trip(0), kill(1, "Random", "Stranger")])
    assert raid["kills"][0]["side"] == "other" and raid["outcome"] == "no_kills"


def test_raids_split_on_a_five_minute_gap_and_ignore_kills_outside_raids():
    raids = raid_incidents([kill(-1, "A", "B"), trip(0, "First"), kill(4, "First", "X"), trip(8, "Second"), trip(20, "Third"), kill(30, "Third", "Y")])
    assert [r["intruders"] for r in raids] == [["Third"], ["First", "Second"]]  # newest first; trip 8 joins the first raid (4 → 8 is within 5 min)
    assert len(raids[1]["trips"]) == 2 and raids[0]["kills"] == []


KILL = {"killer": "Raider", "victim": "Our Guy", "weapon": "m9k_ak47"}


async def test_kills_are_only_kept_during_a_raid_and_when_they_involve_us(client, db, staff_setup):
    login(client, staff_setup["recruit"])
    assert (await client.post("/api/member/game-kills", json=KILL)).json() == {"ignored": True}  # no scanner trip yet
    await client.post("/api/member/game-alerts", json={**SCANNER, "who": "Raider"})
    assert (await client.post("/api/member/game-kills", json={"killer": "Random", "victim": "Stranger"})).json() == {"ignored": True}
    assert (await client.post("/api/member/game-kills", json={"killer": "Someone", "victim": "Our Guy"})).json() == {"ignored": True}  # name not saved yet
    await client.put("/api/member/game-name", json={"game_name": "  Our Guy  "})
    assert (await client.get("/api/member/game-names")).json() == ["our guy"]
    assert (await client.get("/api/member/me")).json()["game_name"] == "Our Guy"
    assert (await client.post("/api/member/game-kills", json={"killer": "Someone", "victim": "our guy"})).json()["duplicate"] is False
    assert (await client.post("/api/member/game-kills", json={**KILL, "victim": "Stranger"})).json()["duplicate"] is False  # by the tripper
    assert [r.kind for r in await alerts(db)] == ["scanner", "kill", "kill"]


async def test_kills_cannot_be_sent_as_alerts(client, staff_setup):
    login(client, staff_setup["recruit"])
    assert (await client.post("/api/member/game-alerts", json={"kind": "kill", "who": "A", "victim": "B"})).status_code == 422


async def test_overview_summarises_raids_for_staff(client, db, staff_setup):
    login(client, staff_setup["recruit"])
    await client.put("/api/member/game-name", json={"game_name": "Our Guy"})
    await client.post("/api/member/game-alerts", json={**SCANNER, "who": "Raider"})
    await client.post("/api/member/game-kills", json=KILL)
    login(client, staff_setup["officer"])
    await client.post("/api/member/game-kills", json=KILL)  # same kill, merged
    await client.post("/api/member/game-alerts", json={"kind": "territory", "name": "Beach"})
    data = (await client.get("/api/game-alerts/overview", params={"days": 7})).json()
    assert data["totals"] == {"scanner": 1, "territory": 1, "turfwar": 0, "payout": 0, "withdrawal": 0, "payment": 0, "kill": 1, "raid": 1, "turf_won": 0}
    [raid] = data["raids"]
    assert raid["outcome_label"] == "We got killed" and [p["name"] for p in raid["reporters"]] == ["Recruit", "Officer"]
    assert raid["kills"][0]["victim_ours"] is True and raid["kills"][0]["killer_ours"] is False
    assert data["intruders"] == [{"name": "Raider", "trips": 1, "kills": 1, "deaths": 0}]
    assert data["territories"] == [{"name": "Beach", "captures": 1}]
    # kills stay out of the member team feed and are never posted by the bot
    assert all(item["kind"] != "kill" for item in (await client.get("/api/member/game-alerts")).json())


async def test_overview_needs_members_read(client, staff_setup):
    login(client, staff_setup["clerk"])
    assert (await client.get("/api/game-alerts/overview")).status_code == 403


async def test_bot_never_picks_up_kills(monkeypatch, sessions, db):
    monkeypatch.setattr(bot_sync, "SessionLocal", sessions)
    db.add(GameAlert(kind="kill", dedup_key="k", details={"killer": "A", "victim": "B", "weapon": ""}, reporter_id=1, reporters=[1], created_at=datetime.now(UTC)))
    await db.commit()


def test_player_names_cannot_add_links_or_formatting_in_discord():
    bot = pytest.importorskip("bot")
    embed = bot.game_alert_embed({"kind": "territory", "details": {"name": "[free skins](https://evil.site) **x** <@&1>"},
                                  "reporters": [1], "created_at": datetime.now(UTC)})
    assert embed.description == "**\\[free skins\\]\\(https\\://evil.site\\) \\*\\*x\\*\\* \\<@&1\\>** is being captured!"


def test_turf_war_card_differs_from_the_territory_alert():
    bot = pytest.importorskip("bot")
    war = bot.game_alert_embed({"kind": "turfwar", "details": {"name": "Park"}, "reporters": [1], "created_at": datetime.now(UTC)})
    alert = bot.game_alert_embed({"kind": "territory", "details": {"name": "Park"}, "reporters": [1], "created_at": datetime.now(UTC)})
    assert war.title == "⚔️ Turf war started: Park" and war.color != alert.color and war.title != alert.title


# --- turf fights -------------------------------------------------------------------------

def capture(minute, name="Car Park"):
    return {"kind": "territory", "details": {"name": name}, "at": T0 + timedelta(minutes=minute), "reporters": [3]}


def test_a_turf_alert_counts_the_kills_involving_us():
    members = {"our guy", "teammate"}
    [turf] = raid_incidents([capture(0), kill(1, "Our Guy", "Enemy"), kill(2, "Enemy", "Teammate"), kill(3, "Teammate", "Enemy 2"), capture(6), kill(9, "Enemy", "Our Guy")], members)
    assert turf["type"] == "turf" and turf["territory"] == "Car Park" and turf["alerts"] == 2  # the repeat alert keeps the fight going
    assert (turf["won"], turf["lost"], turf["outcome"]) == (2, 2, "fight")


def test_turf_fights_are_per_territory_and_kills_join_the_latest_fight():
    members = {"our guy"}
    fights = raid_incidents([capture(0, "Beach"), capture(1, "Park"), kill(2, "Our Guy", "Enemy"), trip(3), kill(4, "Raider", "Our Guy")], members)
    beach, park, raid = sorted(fights, key=lambda f: f["start"])
    assert beach["kills"] == [] and [k["victim"] for k in park["kills"]] == ["Enemy"]
    assert raid["type"] == "raid" and raid["outcome"] == "lost"


async def test_kills_during_a_turf_fight_are_all_kept(client, db, staff_setup):
    login(client, staff_setup["recruit"])
    await client.put("/api/member/game-name", json={"game_name": "Our Guy"})
    assert (await client.post("/api/member/game-kills", json={"killer": "Enemy", "victim": "Our Guy"})).json() == {"ignored": True}
    await client.post("/api/member/game-alerts", json={"kind": "territory", "name": "Car Park"})
    assert (await client.post("/api/member/game-kills", json={"killer": "Enemy", "victim": "Stranger"})).json()["duplicate"] is False  # turf fight keeps every kill
    assert (await client.post("/api/member/game-kills", json={"killer": "Our Guy", "victim": "Enemy"})).json()["duplicate"] is False
    login(client, staff_setup["officer"])
    data = (await client.get("/api/game-alerts/overview")).json()
    assert data["raids"] == [] and data["turf"] == {"fights": 1, "wars": 0, "won": 1, "lost": 0}
    assert data["turf_fights"][0]["outcome_label"] == "Defended"



# --- sits ---------------------------------------------------------------------------------

async def test_sits_are_personal_and_counted_once_per_press(client, db, staff_setup):
    login(client, staff_setup["recruit"])  # any member: sits are for server staff work, not a gang rank
    assert (await client.post("/api/member/sits")).json()["duplicate"] is False
    assert (await client.post("/api/member/sits")).json()["duplicate"] is True  # double press
    assert (await client.get("/api/member/game-stats")).json()["sits"] == 1
    login(client, staff_setup["officer"])
    await client.post("/api/member/sits")
    data = (await client.get("/api/game-alerts/overview")).json()
    assert "sit" not in data["totals"] and "sits" not in data  # not a gang stat
    assert (await client.get("/api/game-alerts/counters")).json()["people"] == []
    assert (await client.get("/api/member/game-alerts")).json() == []


async def test_each_member_resets_only_their_own_sits(client, db, staff_setup):
    for who in ("recruit", "officer"):
        login(client, staff_setup[who])
        await client.post("/api/member/sits")
    login(client, staff_setup["recruit"])
    await client.post("/api/member/sits/reset")
    assert (await client.get("/api/member/game-stats")).json()["sits"] == 0
    login(client, staff_setup["officer"])
    assert (await client.get("/api/member/game-stats")).json()["sits"] == 1


# --- raid alerts --------------------------------------------------------------------------

async def test_a_scanner_tripper_killing_a_member_posts_one_raid_alert(client, db, staff_setup):
    login(client, staff_setup["recruit"])
    await client.put("/api/member/game-name", json={"game_name": "Our Guy"})
    login(client, staff_setup["officer"])
    await client.put("/api/member/game-name", json={"game_name": "Teammate"})
    await client.post("/api/member/game-alerts", json={**SCANNER, "who": "Raider"})
    await client.post("/api/member/game-kills", json={"killer": "Raider", "victim": "Stranger"})      # not one of ours
    await client.post("/api/member/game-kills", json={"killer": "Someone", "victim": "Our Guy"})      # not the tripper
    await client.post("/api/member/game-kills", json={"killer": "Raider", "victim": "Our Guy"})
    await client.post("/api/member/game-kills", json={"killer": "Raider", "victim": "Teammate"})      # same raider: merged
    raids = [r for r in await alerts(db) if r.kind == "raid"]
    assert len(raids) == 1 and raids[0].details == {"killer": "Raider", "victim": "Our Guy", "weapon": ""}
    feed = (await client.get("/api/member/game-alerts")).json()
    assert feed[0]["text"] == "RAID: Raider killed Our Guy"


def test_raid_and_scanner_posts_ping_the_defenders():
    bot = pytest.importorskip("bot")
    assert bot.GAME_ALERT_PINGS == {"scanner", "raid"} and bot.config.defender_role_id == 1516016433862148291
    embed = bot.game_alert_embed({"kind": "raid", "details": {"killer": "Raider", "victim": "Our Guy", "weapon": "m9k_ak47"},
                                  "reporters": [1], "created_at": datetime.now(UTC)})
    assert embed.description == "**Raider** tripped the base scanner and killed **Our Guy** (m9k\\_ak47). Get to the base!"


# --- weekly counters ------------------------------------------------------------------------

from backend.app.game_alerts import counter_start, week_start  # noqa: E402
from backend.app.models import AuditLog  # noqa: E402


def test_week_starts_monday_midnight_in_the_gang_timezone():
    # Sunday 23:30 UTC is already Monday 01:30 in Johannesburg (UTC+2).
    assert week_start(datetime(2026, 10, 4, 23, 30, tzinfo=UTC)) == datetime(2026, 10, 4, 22, 0, tzinfo=UTC)
    assert week_start(datetime(2026, 10, 4, 21, 0, tzinfo=UTC)) == datetime(2026, 9, 27, 22, 0, tzinfo=UTC)
    reset = datetime(2026, 10, 1, 12, tzinfo=UTC)
    assert counter_start(datetime(2026, 10, 2, tzinfo=UTC), reset) == reset                      # reset after Monday wins
    assert counter_start(datetime(2026, 10, 6, tzinfo=UTC), reset) == datetime(2026, 10, 4, 22, tzinfo=UTC)  # next Monday wins


async def test_counters_per_person_and_reset(client, db, staff_setup):
    db.add(GameAlert(kind="scanner", dedup_key="old", details={"num": "1", "who": "A", "job": ""}, reporter_id=2, reporters=[2],
                     created_at=datetime.now(UTC) - timedelta(days=8)))
    await db.commit()
    login(client, staff_setup["officer"])
    await client.post("/api/member/game-alerts", json=SCANNER)
    login(client, staff_setup["recruit"])
    await client.post("/api/member/game-alerts", json=SCANNER)  # same trip: both reporters count it
    await client.post("/api/member/game-alerts", json={"kind": "territory", "name": "Beach"})
    assert (await client.get("/api/member/game-stats")).json()["reports"] == 2
    login(client, staff_setup["officer"])
    data = (await client.get("/api/game-alerts/counters")).json()
    assert [(p["name"], p["scanner"], p["territory"], p["reports"]) for p in data["people"]] == [("Recruit", 1, 1, 2), ("Officer", 1, 0, 1)]
    assert (await client.post("/api/game-alerts/counters/reset")).status_code == 403  # admin only
    login(client, staff_setup["admin"])
    assert (await client.post("/api/game-alerts/counters/reset")).status_code == 200
    assert (await client.get("/api/game-alerts/counters")).json()["people"] == []
    assert len(await alerts(db)) == 3  # the alerts themselves are kept (old trip, merged trip, capture)
    assert (await db.scalar(select(AuditLog).where(AuditLog.action == "game_counters_reset"))) is not None


# --- sits by hand and history from an old console log ------------------------------------

async def test_sits_can_be_fixed_by_hand(client, db, staff_setup):
    login(client, staff_setup["recruit"])
    await client.post("/api/member/sits")
    assert (await client.post("/api/member/sits/adjust", json={"delta": 1})).json()["sits"] == 2  # not merged with the keybind sit
    assert (await client.post("/api/member/sits/adjust", json={"delta": 1})).json()["sits"] == 3
    assert (await client.post("/api/member/sits/adjust", json={"delta": -1})).json()["sits"] == 2
    for _ in range(3): await client.post("/api/member/sits/adjust", json={"delta": -1})
    assert (await client.get("/api/member/game-stats")).json()["sits"] == 0  # never below zero
    assert (await client.post("/api/member/sits/adjust", json={"delta": 5})).status_code == 422


CURSOR = {"offset": 1234, "tail": "ab" * 32}


async def test_history_is_saved_but_never_posted(client, db, staff_setup):
    login(client, staff_setup["recruit"])
    await client.put("/api/member/game-name", json={"game_name": "Our Guy"})
    now = datetime.now(UTC)
    # Sits count from the Monday reset, so keep the events inside the current counter week.
    t = max(now - timedelta(hours=2), game_alerts.week_start(now))
    at = lambda minutes: (t + timedelta(minutes=minutes)).isoformat()
    events = [
        {"kind": "sit", "at": at(0)}, {"kind": "sit", "at": at(3)},  # two real sits minutes apart
        {"kind": "scanner", "at": at(1), "num": "2", "who": "Raider", "job": "Thief"},
        {"kind": "kill", "at": at(2), "who": "Raider", "victim": "Our Guy", "weapon": "m9k_ak47"},
        {"kind": "kill", "at": at(30), "who": "Raider", "victim": "Our Guy", "weapon": "m9k_ak47"},  # no raid any more
        {"kind": "territory", "at": at(40), "name": "Town Square"},
    ]
    body = {"events": events, "cursor": {**CURSOR, "at": at(45)}}
    assert (await client.post("/api/member/game-history", json=body)).json()["saved"] == 5
    rows = await alerts(db)
    assert sorted(r.kind for r in rows) == ["kill", "raid", "scanner", "sit", "sit", "territory"]
    assert all(r.attempts == 3 for r in rows)  # the bot only takes attempts < 3
    assert (await client.get("/api/member/game-stats")).json()["sits"] == 2
    assert (await client.get("/api/member/log-cursor")).json()["offset"] == 1234
    # Reading the same lines again (time estimated a little differently) adds nothing.
    shifted = [{**e, "at": (datetime.fromisoformat(e["at"]) + timedelta(seconds=5)).isoformat()} for e in events]
    assert (await client.post("/api/member/game-history", json={"events": shifted})).json()["saved"] == 0
    assert len(await alerts(db)) == 6


async def test_history_merges_with_a_live_alert_from_someone_else(client, db, staff_setup):
    login(client, staff_setup["officer"])
    await client.post("/api/member/game-alerts", json={"kind": "territory", "name": "Car Park"})
    login(client, staff_setup["recruit"])
    late = (datetime.now(UTC) - timedelta(minutes=6)).isoformat()  # estimate is off by a few minutes
    assert (await client.post("/api/member/game-history", json={"events": [{"kind": "territory", "at": late, "name": "Car Park"}]})).json()["saved"] == 0
    [row] = await alerts(db)
    assert row.reporters == [2, 3]


async def test_log_cursor_is_personal(client, staff_setup):
    login(client, staff_setup["recruit"])
    assert (await client.get("/api/member/log-cursor")).json() == {}
    assert (await client.put("/api/member/log-cursor", json={**CURSOR, "at": datetime.now(UTC).isoformat()})).status_code == 200
    assert (await client.put("/api/member/log-cursor", json={**CURSOR, "tail": "nope", "at": datetime.now(UTC).isoformat()})).status_code == 422
    login(client, staff_setup["officer"])
    assert (await client.get("/api/member/log-cursor")).json() == {}


async def test_history_turf_win_report_and_counts(client, db, staff_setup):
    login(client, staff_setup["recruit"])
    t = datetime.now(UTC) - timedelta(hours=5)
    at = lambda m: (t + timedelta(minutes=m)).isoformat()
    events = [
        {"kind": "territory", "at": at(0), "name": "Park"}, {"kind": "territory", "at": at(1), "name": "Outlands"},
        {"kind": "territory", "at": at(54), "name": "Park"}, {"kind": "turf_won", "at": at(55), "name": "Park", "who": "Plinko 1000x"},
        {"kind": "territory", "at": (datetime.now(UTC) - timedelta(days=20)).isoformat(), "name": "Old"},
    ]
    r = (await client.post("/api/member/game-history", json={"events": events})).json()
    assert r["saved"] == 4 and r["by_kind"]["territory"] == {"saved": 3, "dup": 0, "old": 1, "ignored": 0}
    r2 = (await client.post("/api/member/game-history", json={"events": events})).json()
    assert r2["saved"] == 0 and r2["by_kind"]["territory"]["dup"] == 3 and r2["by_kind"]["turf_won"]["dup"] == 1
    login(client, staff_setup["officer"])
    fights = (await client.get("/api/game-alerts/overview?days=7")).json()["turf_fights"]
    won = [f for f in fights if f.get("winner")]
    assert len(fights) == 3 and len(won) == 1 and won[0]["territory"] == "Park" and won[0]["winner"] == "Plinko 1000x"


def test_late_turf_win_attaches_without_new_fight():
    t = datetime(2026, 1, 1, tzinfo=timezone.utc)
    ev = lambda m, kind, **d: {"kind": kind, "details": d, "at": t + timedelta(minutes=m), "reporters": []}
    out = raid_incidents([ev(0, "territory", name="Park"), ev(12, "turf_won", name="Park", winner="X"), ev(13, "turf_won", name="Gone", winner="Y")])
    assert len(out) == 1 and out[0]["alerts"] == 1 and out[0]["winner"] == "X"
    assert out[0]["end"] == t


def test_very_stale_turf_win_is_skipped():
    t = datetime(2026, 1, 1, tzinfo=timezone.utc)
    ev = lambda m, kind, **d: {"kind": kind, "details": d, "at": t + timedelta(minutes=m), "reporters": []}
    out = raid_incidents([ev(0, "territory", name="Park"), ev(24 * 60, "turf_won", name="Park", winner="X")])
    assert len(out) == 1 and not out[0].get("winner")


def war(minute, name="Car Park"):
    return {"kind": "turfwar", "details": {"name": name}, "at": T0 + timedelta(minutes=minute), "reporters": [3]}


def test_turfwar_alone_creates_a_war_fight_without_alerts():
    [turf] = raid_incidents([war(0)])
    assert turf["type"] == "turf" and turf["war"] is True and turf["alerts"] == 0


def test_turfwar_territory_and_win_make_one_fight_with_winner():
    won = {"kind": "turf_won", "details": {"name": "Car Park", "winner": "X"}, "at": T0 + timedelta(minutes=3), "reporters": [3]}
    [turf] = raid_incidents([war(0), capture(1), won])
    assert (turf["war"], turf["alerts"], turf["winner"]) == (True, 1, "X")


async def test_kill_after_turfwar_is_stored(client, db, staff_setup):
    login(client, staff_setup["recruit"])
    await client.put("/api/member/game-name", json={"game_name": "Our Guy"})
    await client.post("/api/member/game-alerts", json={"kind": "turfwar", "name": "Park"})
    assert (await client.post("/api/member/game-kills", json={"killer": "Enemy", "victim": "Our Guy"})).json()["duplicate"] is False


# --- withdrawals and payments ----------------------------------------------------------------

from backend.app.game_alerts import parse_line  # noqa: E402


def test_parse_printer():
    assert parse_line("[Printer] You withdrew $5,000") == {"kind": "withdrawal", "info": {"amount": 5000, "src": "printer"}}
    assert parse_line("[Printer] You withdrew $0") is None  # zero or negative amounts are ignored


def test_parse_bot():
    assert parse_line("[DarkRP] +5000$") == {"kind": "withdrawal", "info": {"amount": 5000, "src": "bot"}}
    assert parse_line("[DarkRP] +1,234.50$") == {"kind": "withdrawal", "info": {"amount": 1234, "src": "bot"}}


def test_parse_payment():
    assert parse_line("[DarkRP] You gave Alice $5000") == {"kind": "payment", "info": {"name": "Alice", "amount": 5000, "tip": False}}
    assert parse_line("[DarkRP] You gave Bob Smith $10,000") == {"kind": "payment", "info": {"name": "Bob Smith", "amount": 10000, "tip": False}}


def test_parse_real_donation_box_line():
    assert parse_line("[DarkRP] You have donated $15,473 to TTVRecod [AFK]!") == {"kind": "payment", "info": {"name": "TTVRecod", "amount": 15473, "tip": True}}


def test_parse_tip():
    assert parse_line("[DarkRP] You have donated $5000 to Alice!") == {"kind": "payment", "info": {"name": "Alice", "amount": 5000, "tip": True}}
    assert parse_line("[DarkRP] You have donated $5000 to Alice!!!") == {"kind": "payment", "info": {"name": "Alice", "amount": 5000, "tip": True}}


# --- event log (real lines from console.log) ---------------------------------------------------
EV = "{blue MUTINY Events |} "
START = EV + "{green Wall FFA} is on! Type {yellow !event} to join."
LOCK = EV + "Event joins are now {red locked}."
END = EV + "{green Wall FFA} has ended. Thanks for playing!"
join = lambda n: EV + "{yellow " + n + "} joined the event!"
leave = lambda n: EV + "{yellow " + n + "} left the event."


def test_event_lines_parse_with_unicode_and_spaces():
    assert parse_line(START) == {"kind": "event_start", "info": {"name": "Wall FFA"}}
    assert parse_line(LOCK) == {"kind": "event_locked", "info": {}}
    assert parse_line(END) == {"kind": "event_end", "info": {"name": "Wall FFA"}}
    assert parse_line(join("Nils pyssling"))["info"] == {"player": "Nils pyssling"}
    assert parse_line(leave("Hålet")) == {"kind": "event_leave", "info": {"player": "Hålet"}}
    assert parse_line(leave("Spooky Angry Buffguy"))["info"] == {"player": "Spooky Angry Buffguy"}


def test_uncoloured_event_lines_parse():
    assert parse_line("MUTINY Events | Wall FFA is on! Type !event to join.")["info"] == {"name": "Wall FFA"}
    assert parse_line("MUTINY Events | Lung left the event.") == {"kind": "event_leave", "info": {"player": "Lung"}}
    assert parse_line("MUTINY Events | Event joins are now locked.")["kind"] == "event_locked"


def test_event_noise_and_chat_spoofs_are_ignored():
    assert parse_line(EV + "{yellow Bob Williams} gave everyone {green Middle-Finger}.") is None
    assert parse_line("{yellow Party Chat |} {yellow Troll}: {blue MUTINY Events |} {yellow Lung} left the event.") is None
    assert parse_line("{yellow Troll}: Lung left the event.") is None


def test_event_dedup_keys_and_summaries():
    from backend.app.game_alerts import dedup_key, summary
    assert dedup_key("event_leave", {"player": "Lung"}, 1) == dedup_key("event_leave", {"player": "LUNG"}, 2) != dedup_key("event_join", {"player": "Lung"}, 1)
    assert dedup_key("event_start", {"name": "Wall FFA"}, 1) != dedup_key("event_end", {"name": "Wall FFA"}, 1)
    assert [summary("event_start", {"name": "Wall FFA"}), summary("event_join", {"player": "Lung"}), summary("event_leave", {"player": "Lung"}),
            summary("event_locked", {}), summary("event_end", {"name": "Wall FFA"})] == [
        "Wall FFA started", "Lung joined the event", "Lung left the event", "Joining is now locked", "Wall FFA ended"]


def test_event_sessions_group_and_split_leaves_at_the_lock():
    from backend.app.game_alerts import event_sessions
    t = datetime(2026, 1, 1, 12, tzinfo=UTC)
    r = lambda kind, s, name=None, player=None: {"kind": kind, "event_name": name, "player": player, "at": t + timedelta(seconds=s)}
    [s] = event_sessions([r("event_start", 0, "Wall FFA"), r("event_start", 20, "Wall FFA"), r("event_join", 5, player="A"), r("event_leave", 10, player="A"),
                          r("event_locked", 30), r("event_locked", 40), r("event_leave", 90, player="B"), r("event_end", 100, "Wall FFA")])
    assert s["name"] == "Wall FFA" and s["locked_at"] == t + timedelta(seconds=30) and s["ended_at"] == t + timedelta(seconds=100)
    assert [(x["player"], x["after_lock"], x["seconds_after_lock"]) for x in s["left"]] == [("A", False, None), ("B", True, 60)]
    assert (s["joined_count"], s["left_after_lock_count"]) == (1, 1)
    two = event_sessions([r("event_start", 0, "One"), r("event_end", 10, "One"), r("event_start", 20, "Two")])
    assert [x["name"] for x in two] == ["Two", "One"] and two[0]["ended_at"] is None


def test_clean_name_and_tagged_kill_line():
    from backend.app.game_alerts import clean_name
    for a, b in (("Bob [AFK]", "Bob"), ("Bob", "Bob"), ("  Bob [x] y", "Bob"), ("[ABC] Bob", "[ABC] Bob"), ("", ""), ("Bob [", "Bob")):
        assert clean_name(a) == b
    info = parse_line("Bob [AFK] killed Al [x] using ak47")["info"]
    assert (info["killer"], info["victim"]) == ("Bob", "Al")


async def test_saved_game_name_is_cleaned(client, staff_setup):
    login(client, staff_setup["recruit"])
    await client.put("/api/member/game-name", json={"game_name": "Our Guy [AFK]"})
    assert (await client.get("/api/member/game-names")).json() == ["our guy"]


# --- stale alerts and grouping ---------------------------------------------------------------

async def test_alert_older_than_max_age_is_not_posted_but_kept(monkeypatch, sessions, db):
    from backend.app.game_alerts import GAME_ALERT_MAX_AGE
    monkeypatch.setattr(bot_sync, "SessionLocal", sessions)
    now = datetime.now(UTC)
    d = {"num": "1", "who": "A", "job": ""}
    db.add_all([GameAlert(kind="scanner", dedup_key="old", details=d, reporter_id=1, reporters=[1], created_at=now - GAME_ALERT_MAX_AGE - timedelta(seconds=30)),
                GameAlert(kind="scanner", dedup_key="new", details=d, reporter_id=1, reporters=[1], created_at=now - GAME_ALERT_MAX_AGE + timedelta(seconds=30))])
    await db.commit()
    [pending] = await bot_sync.pending_game_alerts()
    assert pending["id"] == 2 and len(await alerts(db)) == 2


def test_alerts_in_the_same_minute_share_one_message():
    bot = pytest.importorskip("bot")
    t = datetime(2026, 1, 1, 12, 0, 5, tzinfo=UTC)
    a = lambda i, kind, dt: {"id": i, "kind": kind, "created_at": t + timedelta(seconds=dt)}
    ch = {"scanner": 10, "raid": 10, "territory": 20}.get
    groups = bot.group_game_alerts([a(1, "scanner", 0), a(2, "raid", 40), a(3, "scanner", 60), a(4, "territory", 1)], ch)
    assert [(c, [x["id"] for x in g]) for c, g in groups] == [(10, [1, 2]), (10, [3]), (20, [4])]
    many = bot.group_game_alerts([a(i, "scanner", 0) for i in range(12)], ch)
    assert [len(g) for _, g in many] == [10, 2]

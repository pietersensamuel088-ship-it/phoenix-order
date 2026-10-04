"""Announcement mentions: who gets pinged when an announcement is posted to Discord."""
from backend.app.channels import mention_line
from backend.app.models import Setting

from .conftest import login

ROLE, USER = "1516016434088640545", "246963577896960002"


def test_mention_line():
    assert mention_line(None) == "" and mention_line({}) == ""
    assert mention_line({"everyone": True, "here": True, "roles": [ROLE], "users": [USER]}) == f"@everyone @here <@&{ROLE}> <@{USER}>"
    assert mention_line({"roles": [ROLE]}) == f"<@&{ROLE}>"


async def test_mentions_are_saved_and_returned(client, db, staff_setup):
    login(client, staff_setup["admin"])
    body = {"title": "Raid tonight", "body": "Be online at 9", "published": True,
            "mentions": {"here": True, "roles": [ROLE, ROLE], "users": [USER]}}
    created = (await client.post("/api/announcements", json=body)).json()
    row = next(r for r in (await client.get("/api/admin/announcements")).json() if r["id"] == created["id"])
    # Duplicates are dropped; flags that were not sent default to off.
    assert row["mentions"] == {"everyone": False, "here": True, "roles": [ROLE], "users": [USER]}
    # Clearing every mention stores nothing.
    cleared = {**body, "mentions": {"everyone": False, "here": False, "roles": [], "users": []}}
    await client.patch(f"/api/announcements/{created['id']}", json=cleared)
    row = next(r for r in (await client.get("/api/admin/announcements")).json() if r["id"] == created["id"])
    assert row["mentions"] is None


async def test_mentions_reach_the_bot(client, db, sessions, staff_setup, monkeypatch):
    from backend.app import bot_sync
    monkeypatch.setattr(bot_sync, "SessionLocal", sessions)
    db.add(Setting(key="channel_defaults", value={"announcement_channel_id": "111111111111111111"}))
    await db.commit()
    login(client, staff_setup["admin"])
    created = (await client.post("/api/announcements", json={
        "title": "Meeting", "body": "Friday 23:00", "published": True, "post_to": "announcement_channel_id",
        "mentions": {"everyone": True}})).json()
    assert created["discord"]["queued"] is True
    item = await bot_sync.announcement_for_post(created["id"])
    assert item["mentions"]["everyone"] is True


async def test_mentions_validation(client, staff_setup):
    login(client, staff_setup["admin"])
    base = {"title": "Hello", "body": "World", "published": True}
    # IDs must be Discord snowflakes: no names, no injected "@everyone" text.
    assert (await client.post("/api/announcements", json={**base, "mentions": {"roles": ["@everyone"]}})).status_code == 422
    assert (await client.post("/api/announcements", json={**base, "mentions": {"users": ["123"]}})).status_code == 422
    too_many = [str(10**17 + i) for i in range(51)]
    assert (await client.post("/api/announcements", json={**base, "mentions": {"users": too_many}})).status_code == 422
    # Only admins publish announcements.
    login(client, staff_setup["officer"])
    assert (await client.post("/api/announcements", json={**base, "mentions": {"everyone": True}})).status_code == 403

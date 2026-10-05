"""Member Panel roster order: rank, then who is around, then name."""
from .conftest import add_member, login


async def test_roster_is_ordered_by_rank_then_activity_then_name(client, db, staff_setup):
    await add_member(db, 5, [100], display_name="zed", status="online")
    await add_member(db, 6, [100], display_name="Amy", status="idle")
    await add_member(db, 7, [100], display_name="bob", is_online=True)
    await add_member(db, 8, [], display_name="Aaron", status="online")  # no rank: last
    login(client, staff_setup["recruit"])
    names = [m["display_name"] for m in (await client.get("/api/member/roster")).json()]
    assert names == ["Admin", "Officer", "Clerk", "bob", "zed", "Amy", "Recruit", "Aaron"]

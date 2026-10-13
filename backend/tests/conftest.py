"""Shared fixtures: an in-memory SQLite database and an ASGI client for the FastAPI app.

The settings are pinned here, before any app module is imported, so the tests never read
the real .env values (database, Discord secrets, meeting schedule) or touch the network.
"""
import os

TEST_ENV = {
    "DATABASE_URL": "sqlite+aiosqlite://",
    "DISCORD_CLIENT_ID": "test-client",
    "DISCORD_CLIENT_SECRET": "test-secret",
    "DISCORD_REDIRECT_URI": "http://testserver/api/auth/callback",
    "DISCORD_GUILD_ID": "1000",
    "SESSION_SECRET": "test-session-secret",
    "FRONTEND_ORIGIN": "http://testserver",
    "PUBLIC_APP_URL": "http://testserver",
    "COOKIE_SECURE": "false",
    "STEAM_API_KEY": "",
    "RATE_LIMIT_STORAGE_URI": "memory://",
    "MEETING_TIMEZONE": "Africa/Johannesburg",
    "MEETING_WEEKDAY": "4",
    "MEETING_TIME": "23:00",
    "MEETING_REMINDER_MINUTES": "60",
    "DISCORD_TOKEN": "test-token",
    "MEETING_REMINDERS": "off",
}
os.environ.update(TEST_ENV)

import httpx  # noqa: E402
import pytest  # noqa: E402
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine  # noqa: E402
from sqlalchemy.pool import StaticPool  # noqa: E402

from backend.app import main  # noqa: E402
from backend.app.db import get_session  # noqa: E402
from backend.app.models import Base, Member, Rank  # noqa: E402

ALL_PERMISSIONS = ["members.read", "members.rank", "blacklist.manage", "loa.read", "loa.manage", "audit.read", "meetings.manage"]


@pytest.fixture
async def engine():
    engine = create_async_engine("sqlite+aiosqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False})
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    yield engine
    await engine.dispose()


@pytest.fixture
def sessions(engine):
    return async_sessionmaker(engine, expire_on_commit=False)


@pytest.fixture
async def db(sessions):
    async with sessions() as session:
        yield session


@pytest.fixture
async def client(sessions):
    async def override():
        async with sessions() as session:
            yield session

    main.app.dependency_overrides[get_session] = override
    main.limiter.enabled = False
    transport = httpx.ASGITransport(app=main.app)
    async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as http:
        yield http
    main.app.dependency_overrides.clear()
    main.limiter.enabled = True


def login(http: httpx.AsyncClient, member_id: int, roles: list[int] | None = None) -> None:
    """Give the client a signed session cookie, exactly like the OAuth callback does."""
    http.cookies.clear()
    http.cookies.set("phoenix_session", main.serializer.dumps({"id": member_id, "roles": roles or []}))


async def add_member(db, discord_id: int, roles: list[int] | None = None, **values) -> Member:
    member = Member(discord_id=discord_id, username=values.pop("username", f"user{discord_id}"), display_name=values.pop("display_name", f"User {discord_id}"), discord_roles=roles or [], **values)
    db.add(member)
    await db.commit()
    return member


async def add_rank(db, role_id: int, position: int, staff: bool = True, permissions: list[str] | None = None, name: str | None = None, active: bool = True) -> Rank:
    rank = Rank(discord_role_id=role_id, name=name or f"Rank {position}", position=position, staff_access=staff, permissions=permissions or [], active=active, auto=False)
    db.add(rank)
    await db.commit()
    return rank


@pytest.fixture
async def staff_setup(db):
    """A typical hierarchy: admin (90) > officer (50, rank+read) > member rank (10, no staff access)."""
    await add_rank(db, 900, 90, permissions=["admin"], name="Leader")
    await add_rank(db, 500, 50, permissions=["members.read", "members.rank"], name="Officer")
    await add_rank(db, 300, 30, permissions=["audit.read"], name="Clerk")
    await add_rank(db, 100, 10, staff=False, name="Recruit")
    await add_member(db, 1, [900], display_name="Admin")
    await add_member(db, 2, [500], display_name="Officer")
    await add_member(db, 3, [100], display_name="Recruit")
    await add_member(db, 4, [300], display_name="Clerk")
    return {"admin": 1, "officer": 2, "recruit": 3, "clerk": 4}

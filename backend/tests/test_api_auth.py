"""Authentication, OAuth and permission checks on the API."""
from datetime import datetime, timezone
from urllib.parse import parse_qs, urlparse

import pytest

from backend.app import main
from backend.app.models import AuditLog
from sqlalchemy import select

from .conftest import add_member, login

# Every staff endpoint and the permission it needs (None = any staff rank).
STAFF_ENDPOINTS = [
    ("GET", "/api/me", None),
    ("GET", "/api/dashboard", None),
    ("GET", "/api/ranks", None),
    ("GET", "/api/base-info", None),
    ("GET", "/api/voice-channels", None),
    ("GET", "/api/wheels", None),
    ("GET", "/api/members", "members.read"),
    ("GET", "/api/members/3", "members.read"),
    ("GET", "/api/admin/tickets", "members.read"),
    ("GET", "/api/audit-logs", "audit.read"),
    ("GET", "/api/blacklists", "blacklist.manage"),
    ("GET", "/api/loas", "loa.read"),
    ("GET", "/api/discord-roles", "admin"),
    ("GET", "/api/channel-settings", "admin"),
    ("GET", "/api/announcement-channels", "admin"),
    ("GET", "/api/admin/announcements", "admin"),
    ("GET", "/api/meeting-notes/prefill", "admin"),
    ("GET", "/api/meeting-forms", "meetings.manage"),
    ("POST", "/api/blacklists/sync", "blacklist.manage"),
    ("DELETE", "/api/admin/tickets/1", "admin"),
    ("DELETE", "/api/announcements/1", "admin"),
]

MEMBER_ENDPOINTS = ["/api/member/me", "/api/member/roster", "/api/member/loa", "/api/member/announcements", "/api/member/meetings", "/api/member/ranks", "/api/member/audits", "/api/member/tickets", "/api/member/meeting-form"]


async def test_health(client):
    response = await client.get("/api/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


@pytest.mark.parametrize("method,path,permission", STAFF_ENDPOINTS)
async def test_staff_endpoints_require_login(client, method, path, permission):
    response = await client.request(method, path)
    assert response.status_code == 401


@pytest.mark.parametrize("path", MEMBER_ENDPOINTS)
async def test_member_endpoints_require_login(client, path):
    assert (await client.get(path)).status_code == 401


async def test_forged_cookie_is_rejected(client, staff_setup):
    client.cookies.set("phoenix_session", main.serializer.dumps({"id": 1, "roles": [900]})[:-3] + "abc")
    assert (await client.get("/api/me")).status_code == 401


async def test_cookie_signed_with_another_secret_is_rejected(client, staff_setup):
    from itsdangerous import URLSafeTimedSerializer
    client.cookies.set("phoenix_session", URLSafeTimedSerializer("other", salt="phoenix-session").dumps({"id": 1, "roles": [900]}))
    assert (await client.get("/api/me")).status_code == 401


@pytest.mark.parametrize("method,path,permission", STAFF_ENDPOINTS)
async def test_non_staff_member_is_forbidden(client, staff_setup, method, path, permission):
    login(client, staff_setup["recruit"])
    assert (await client.request(method, path)).status_code == 403


@pytest.mark.parametrize("method,path,permission", [e for e in STAFF_ENDPOINTS if e[2]])
async def test_staff_without_the_permission_is_forbidden(client, staff_setup, method, path, permission):
    login(client, staff_setup["clerk"])  # only audit.read
    expected = 403 if permission != "audit.read" else 200
    assert (await client.request(method, path)).status_code == expected


async def test_cookie_roles_cannot_escalate_when_member_record_exists(client, staff_setup):
    # The recruit claims the admin role in the cookie; the bot-synced record wins.
    login(client, staff_setup["recruit"], roles=[900])
    assert (await client.get("/api/me")).status_code == 403


async def test_admin_can_use_admin_endpoints(client, staff_setup):
    login(client, staff_setup["admin"])
    me = (await client.get("/api/me")).json()
    assert me["rank"]["name"] == "Leader"
    assert me["permissions"] == ["admin"]
    assert (await client.get("/api/channel-settings")).status_code == 200
    assert (await client.get("/api/members")).status_code == 200  # admin implies every permission


async def test_loa_manage_implies_loa_read(client, db):
    from .conftest import add_rank
    await add_rank(db, 700, 70, permissions=["loa.manage"])
    await add_member(db, 7, [700])
    login(client, 7)
    assert (await client.get("/api/loas")).status_code == 200


async def test_inactive_rank_gives_no_access(client, db):
    from .conftest import add_rank
    await add_rank(db, 800, 80, permissions=["admin"], active=False)
    await add_member(db, 8, [800])
    login(client, 8)
    assert (await client.get("/api/me")).status_code == 403


async def test_staff_who_left_the_server_loses_access(client, db, staff_setup):
    # Regression: current_user ignored left_at, so a kicked officer kept the Command Center for the rest of the 8h session.
    member = await db.get(main.Member, staff_setup["admin"])
    member.left_at = datetime.now(timezone.utc)
    await db.commit()
    login(client, staff_setup["admin"])
    assert (await client.get("/api/me")).status_code == 403
    assert (await client.get("/api/channel-settings")).status_code == 403
    assert (await client.get("/api/auth/session")).json() == {"logged_in": False}


async def test_member_who_left_cannot_use_member_panel(client, db):
    await add_member(db, 50, [], left_at=datetime.now(timezone.utc))
    login(client, 50)
    assert (await client.get("/api/member/me")).status_code == 403


async def test_auth_session(client, staff_setup):
    assert (await client.get("/api/auth/session")).json() == {"logged_in": False}
    login(client, staff_setup["officer"])
    assert (await client.get("/api/auth/session")).json() == {
        "logged_in": True, "is_staff": True, "is_mutiny_staff": False, "discord_id": "2",
        "display_name": "Officer", "username": "user2", "avatar_url": None,
    }
    login(client, staff_setup["recruit"])
    assert (await client.get("/api/auth/session")).json()["is_staff"] is False


async def test_logout_clears_the_cookie(client):
    response = await client.post("/api/auth/logout")
    assert response.status_code == 204
    assert "phoenix_session=" in response.headers["set-cookie"]


# --- OAuth ---------------------------------------------------------------------------

async def test_login_url_carries_a_state_bound_to_a_cookie(client):
    response = await client.get("/api/auth/login")
    assert response.status_code == 200
    url = urlparse(response.json()["url"])
    query = parse_qs(url.query)
    assert url.netloc == "discord.com"
    assert query["client_id"] == ["test-client"]
    assert query["redirect_uri"] == ["http://testserver/api/auth/callback"]
    state = query["state"][0]
    assert len(state) >= 20
    assert response.cookies.get(main.OAUTH_STATE_COOKIE) == state
    assert "httponly" in response.headers["set-cookie"].lower()


async def test_login_states_are_unique(client):
    first = parse_qs(urlparse((await client.get("/api/auth/login")).json()["url"]).query)["state"]
    second = parse_qs(urlparse((await client.get("/api/auth/login")).json()["url"]).query)["state"]
    assert first != second


@pytest.mark.parametrize("params,cookie", [
    ({"code": "abc"}, None),                         # no state at all (the old behaviour)
    ({"code": "abc", "state": "x"}, None),           # state but the browser never started a login
    ({"code": "abc", "state": "attacker"}, "mine"),  # someone else's login link
    ({"state": "mine"}, "mine"),                     # user cancelled on Discord: no code
])
async def test_callback_rejects_missing_or_mismatched_state(client, monkeypatch, params, cookie):
    # Regression: the callback accepted any code, allowing login CSRF. Discord must not even be contacted.
    monkeypatch.setattr(main.httpx, "AsyncClient", lambda *a, **k: pytest.fail("Discord was contacted"))
    if cookie:
        client.cookies.set(main.OAUTH_STATE_COOKIE, cookie)
    response = await client.get("/api/auth/callback", params=params)
    assert response.status_code == 400


class FakeResponse:
    def __init__(self, status_code, data):
        self.status_code, self._data = status_code, data

    def json(self):
        return self._data


class FakeDiscord:
    """Stands in for httpx.AsyncClient talking to Discord's OAuth API."""
    token_status = 200

    def __init__(self, *args, **kwargs):
        pass

    async def __aenter__(self):
        return self

    async def __aexit__(self, *exc):
        return False

    async def post(self, url, data):
        assert data["code"] == "good-code"
        return FakeResponse(self.token_status, {"access_token": "token"} if self.token_status == 200 else {"error": "invalid_grant"})

    async def get(self, url, headers):
        if url.endswith("/users/@me"):
            return FakeResponse(200, {"id": "2", "username": "officer"})
        return FakeResponse(200, {"roles": ["500"]})


async def test_callback_with_matching_state_logs_in(client, db, staff_setup, monkeypatch):
    monkeypatch.setattr(main.httpx, "AsyncClient", FakeDiscord)
    login_response = await client.get("/api/auth/login")
    state = parse_qs(urlparse(login_response.json()["url"]).query)["state"][0]
    response = await client.get("/api/auth/callback", params={"code": "good-code", "state": state})
    assert response.status_code == 302
    assert response.headers["location"] == "http://testserver/command-center"
    cookies = response.headers.get_list("set-cookie")
    assert any(c.startswith("phoenix_session=") for c in cookies)
    assert any(c.startswith(f"{main.OAUTH_STATE_COOKIE}=") and "Max-Age=0" in c for c in cookies)  # state is single use
    audit = await db.scalar(select(AuditLog).where(AuditLog.action == "staff_login"))
    assert audit.actor_id == 2


async def test_callback_with_rejected_code_is_a_client_error(client, staff_setup, monkeypatch):
    # Previously raise_for_status() turned an expired/reused code into a 500.
    monkeypatch.setattr(FakeDiscord, "token_status", 400)
    monkeypatch.setattr(main.httpx, "AsyncClient", FakeDiscord)
    client.cookies.set(main.OAUTH_STATE_COOKIE, "s")
    response = await client.get("/api/auth/callback", params={"code": "good-code", "state": "s"})
    assert response.status_code == 400

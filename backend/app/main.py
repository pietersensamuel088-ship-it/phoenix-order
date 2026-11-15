from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
from typing import Annotated, Any, Literal
from urllib.parse import urlencode
from difflib import SequenceMatcher
import hashlib
import io
import json
import os
import re
import secrets
import zipfile
from zoneinfo import ZoneInfo
import httpx
from fastapi import Depends, FastAPI, File, HTTPException, Request, Response, UploadFile
from fastapi.responses import FileResponse, JSONResponse
from pathlib import Path
from fastapi.middleware.cors import CORSMiddleware
from itsdangerous import BadSignature, URLSafeTimedSerializer
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from pydantic import BaseModel, ConfigDict, Field, StrictBool
from slowapi import Limiter
from slowapi.errors import RateLimitExceeded
from slowapi.middleware import SlowAPIMiddleware
from slowapi.util import get_remote_address
from sqlalchemy import delete, func, or_, select, text, update
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import undefer
from sqlalchemy.orm.attributes import flag_modified
from .config import settings
from .db import get_session
from .permissions import granted_by_discord
from . import game_alerts, meetings
from .changelog import read_version
from .channels import ANNOUNCEMENT_KEYS, CHANNEL_KEYS, CHANNEL_SETTINGS
from .staff_ai import (
    check_rate_limit,
    generate_staff_ai_response,
    notify_owner_of_security_alert,
)
from .discord_tickets import (
    ALL_PRIORITIES,
    CLOSE_DELAY_MAP,
    DEFAULT_TICKET_SETTINGS,
    is_valid_snowflake,
    resolve_ticket_settings,
    serialize_ticket_detail,
    serialize_ticket_summary,
    validate_ticket_settings,
)
from .models import (
    ActionStatus, Announcement, AuditLog, BaseCheck, BaseCheckImage, Blacklist, ConsoleImportLog,
    CustomMeeting, DiscordRole, DiscordTicket, EventLog, GameAlert, GangMegabase, GangMegabaseImage,
    GangTemplate, Loa, ManagedAction, Member,
    PayoutRound, PayoutWithdrawal, PayoutPayment, Player, PlayerEvent, PlayerNameHistory,
    PlayerRelationship, Rank, MeetingForm, Setting, TempPartyGrant, Ticket, Wheel,
)
from .base_checklist_rules import (
    NORMAL_BASE_RULES,
    MEGABASE_RULES,
    VALID_BASE_TYPES,
    VALID_STATUSES,
    compute_derived_status,
    generate_initial_items,
    get_daily_restart_window,
    get_rules_for_type,
    is_active_reset,
    summarize_items,
)
from .player_parser import (
    clean_player_name,
    generate_event_fingerprint,
    get_or_create_player,
    ingest_player_event,
    normalize_name,
    parse_player_line,
)

cfg = settings(); serializer = URLSafeTimedSerializer(cfg.session_secret, salt="phoenix-session")
SESSION_MAX_AGE = 60 * 60 * 24 * 365  # 365 days (sliding persistent login)
def hash_token(token: str) -> str: return hashlib.sha256(token.encode()).hexdigest()
def refresh_session_cookie(response: Response, member_id: int, roles: list[int] | None = None) -> None:
    response.set_cookie(
        "phoenix_session",
        serializer.dumps({"id": int(member_id), "roles": list(roles or [])}),
        httponly=True,
        secure=cfg.cookie_secure,
        samesite="lax",
        max_age=SESSION_MAX_AGE,
        path="/",
    )
def rate_limit_key(request: Request) -> str:
    """Rate-limit tray apps by token, authenticated staff by Discord ID, public traffic by IP."""
    auth=request.headers.get("authorization","")
    if auth.startswith("Bearer ") and request.url.path in {"/api/member/console-ingest","/api/member/console-filter-rules","/api/member/console-heartbeat","/api/member/console-test"}: return f"console:{hash_token(auth[7:].strip())[:16]}"
    raw=request.cookies.get("phoenix_session")
    try:
        user=serializer.loads(raw,max_age=SESSION_MAX_AGE) if raw else None
        if user and user.get("id"):
            return f"staff:{user['id']}"
    except BadSignature:
        pass
    return f"ip:{get_remote_address(request)}"

limiter = Limiter(key_func=rate_limit_key, storage_uri=cfg.rate_limit_storage_uri, strategy="moving-window", default_limits=["120/minute"])
app = FastAPI(title="Phoenix Order API", version="1.0.0", docs_url="/api/docs", openapi_url="/api/openapi.json")
app.add_middleware(SlowAPIMiddleware)
app.add_middleware(CORSMiddleware, allow_origins=[cfg.frontend_origin], allow_credentials=True, allow_methods=["GET","POST","PUT","PATCH","DELETE"], allow_headers=["Content-Type"])
app.state.limiter = limiter
@app.exception_handler(RequestValidationError)
async def validation_error(request: Request, exc: RequestValidationError):
    # heartbeat contract says 400; every other route keeps FastAPI's 422
    return JSONResponse({"detail":"Invalid heartbeat" if request.url.path.endswith("/console-heartbeat") else jsonable_encoder(exc.errors())},400 if request.url.path.endswith("/console-heartbeat") else 422)
app.add_exception_handler(RateLimitExceeded, lambda request, exc: Response("Rate limit exceeded", 429, headers={"Retry-After":"60"}))

class RankAction(BaseModel):
    new_rank_role_id: int
    reason: str = Field(min_length=3, max_length=1000)
class BlacklistRequest(BaseModel):
    steam_id64: str = Field(pattern=r"^\d{17}$")
    reason: str = Field(min_length=3, max_length=1000)
    in_game_name: str | None = Field(default=None, max_length=100)
class RankPayload(BaseModel):
    discord_role_id: int
    name: str = Field(min_length=1, max_length=100)
    position: int = Field(ge=0, le=10000)
    staff_access: bool = False
    permissions: list[str] = Field(default_factory=list, max_length=20)
    active: bool = True
DiscordId = Annotated[str, Field(pattern=r"^[0-9]{15,21}$")]
class AnnouncementMentions(BaseModel):
    everyone: bool = False
    here: bool = False
    roles: list[DiscordId] = Field(default_factory=list, max_length=25)
    users: list[DiscordId] = Field(default_factory=list, max_length=50)
class AnnouncementPayload(BaseModel):
    title: str = Field(min_length=3, max_length=200)
    body: str = Field(min_length=3, max_length=10000)
    published: bool = False
    kind: Literal["general", "meeting"] = "general"
    details: dict | None = None
    post_to: str | None = Field(default=None, max_length=64)  # announcement channel key; None keeps it on the website only
    ping: bool = True  # let @mentions in the text notify people and roles
    mentions: AnnouncementMentions | None = None  # extra pings added above the Discord post
class WinnerPayload(BaseModel):
    name: str = Field(min_length=1, max_length=100)
class ReasonUpdate(BaseModel):
    reason: str = Field(min_length=3, max_length=1000)
TEMP_PARTY_DEFAULT_MAX_HOURS=24
TEMP_PARTY_CEILING_HOURS=168
class TempPartyGrantRequest(BaseModel):
    member_id: int = Field(gt=0)
    hours: int = Field(ge=1)
    reason: str = Field(min_length=3, max_length=1000)
class TempPartyRevoke(BaseModel):
    member_id: int = Field(gt=0)
    reason: str = Field(min_length=3, max_length=1000)
class LoaCreate(BaseModel):
    member_id: int = Field(gt=0)
    reason: str = Field(min_length=3, max_length=1000)
    starts_at: datetime
    ends_at: datetime
class LoaUpdate(BaseModel):
    reason: str = Field(min_length=3, max_length=1000)
    starts_at: datetime
    ends_at: datetime
class BaseInfoUpdate(BaseModel):
    party_name: str | None = Field(default=None, min_length=1, max_length=100)
    party_password: str | None = Field(default=None, min_length=1, max_length=150)
    base_location: str | None = Field(default=None, min_length=1, max_length=200)
    reason: str = Field(min_length=3, max_length=1000)
class WheelPayload(BaseModel):
    title: str = Field(default="Giveaway wheel", min_length=1, max_length=200)
    names: list[Annotated[str, Field(min_length=1, max_length=100)]] = Field(min_length=1, max_length=1000)
    winners: list[Annotated[str, Field(min_length=1, max_length=100)]] = Field(default_factory=list, max_length=50)
    prize: str | None = Field(default=None, max_length=200)
class WheelUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    prize: str | None = Field(default=None, max_length=200)

class TicketCreate(BaseModel):
    category: str = Field(pattern=r"^(report_player|report_officer|anonymous|general_ticket|suggestion|custom_request)$")
    title: str = Field(min_length=3, max_length=200)
    description: str = Field(min_length=5, max_length=4000)
    target_name: str | None = Field(default=None, max_length=100)
    target_id: str | None = Field(default=None, max_length=50)
    is_anonymous: bool = Field(default=False)

class TicketReply(BaseModel):
    text: str = Field(min_length=1, max_length=2000)

class TicketStatusUpdate(BaseModel):
    status: str = Field(pattern=r"^(open|in_progress|resolved|closed)$")
    staff_notes: str | None = Field(default=None, max_length=2000)

async def add_audit(db: AsyncSession, action: str, actor_id: int, target_id: int | None = None, old=None, new=None, reason: str | None = None) -> AuditLog:
    row=AuditLog(action=action,actor_id=actor_id,target_id=target_id,old_value=old,new_value=new,reason=reason)
    db.add(row)
    await db.flush()
    return row

OWNER_DISCORD_IDS = {1162838607220965377}
OWNER_DISCORD_NAMES = {"ttvrecord_00022", "TTVRecod", "ttvrecod"}

async def current_user(request: Request, db: AsyncSession = Depends(get_session)) -> dict:
    raw = request.cookies.get("phoenix_session")
    try: user = serializer.loads(raw, max_age=SESSION_MAX_AGE) if raw else None
    except BadSignature: user = None
    if not user: raise HTTPException(401, "Login required")
    if user.get("id") in OWNER_DISCORD_IDS:
        return {
            **user,
            "rank_position": 99999,
            "permissions": {"admin", "members.read", "members.rank", "blacklist.manage", "loa.read", "loa.manage", "audit.read", "mutiny.staff"},
            "is_admin": True,
            "is_owner": True,
        }
    member = await db.get(Member, user["id"])
    if member and member.left_at is not None: raise HTTPException(403, "You must be an active Phoenix Order member")
    if member: user = {**user, "roles": member.discord_roles or []}
    ranks = (await db.scalars(select(Rank).where(Rank.active.is_(True), Rank.discord_role_id.in_(user["roles"])))).all()
    highest = max(ranks, key=lambda r: r.position, default=None)
    if not highest or not highest.staff_access: raise HTTPException(403, "Phoenix Order staff access required")
    return {**user, "rank_position": highest.position, "permissions": set(highest.permissions or [])}

async def any_staff_user(request: Request, db: AsyncSession = Depends(get_session)) -> dict:
    """Allows any Phoenix Order staff, Mutiny staff (Trial Mod+), or Owner (1162838607220965377)."""
    raw = request.cookies.get("phoenix_session")
    try: user = serializer.loads(raw, max_age=SESSION_MAX_AGE) if raw else None
    except BadSignature: user = None
    if not user: raise HTTPException(401, "Login required")
    
    uid = user.get("id")
    if uid in OWNER_DISCORD_IDS:
        return {
            **user,
            "id": uid,
            "display_name": "TTVRecod",
            "rank_position": 99999,
            "permissions": {"admin", "members.read", "mutiny.staff"},
            "is_admin": True,
            "is_owner": True,
        }
        
    member = await db.get(Member, uid)
    if not member or member.left_at is not None:
        raise HTTPException(403, "You must be an active community member")
        
    member_roles = member.discord_roles or []
    ranks = (await db.scalars(select(Rank).where(Rank.active.is_(True), Rank.discord_role_id.in_(member_roles)))).all()
    highest = max(ranks, key=lambda r: r.position, default=None)
    all_perms = set()
    for r in ranks:
        if r.permissions: all_perms.update(r.permissions)
        
    mutiny_setting = await setting_value(db, "mutiny_staff")
    mutiny_role_ids = {int(x) for x in mutiny_setting.get("role_ids", []) if str(x).isdigit()} | set(MUTINY_STAFF_ROLES.keys())
    member_roles_set = {int(x) for x in member_roles if str(x).isdigit()}
    has_mutiny_role = bool(mutiny_role_ids & member_roles_set)
    is_mutiny_staff = bool("admin" in all_perms or "mutiny.staff" in all_perms or has_mutiny_role)
    is_phoenix_staff = bool(highest and highest.staff_access)
    
    if not is_phoenix_staff and not is_mutiny_staff:
        raise HTTPException(403, "Staff clearance required (Mutiny Staff or Phoenix Order Staff)")
        
    is_admin = bool("admin" in all_perms or (highest and highest.position >= 100))
    display_name = member.display_name or member.username or str(member.discord_id)
    return {
        **user,
        "id": member.discord_id,
        "display_name": display_name,
        "rank_position": highest.position if highest else 0,
        "permissions": all_perms,
        "is_admin": is_admin,
        "is_mutiny_staff": is_mutiny_staff,
    }

def require(permission: str):
    async def checker(user: dict = Depends(current_user)):
        if user.get("is_owner"): return user
        granted=user["permissions"]
        implied=(permission=="loa.read" and "loa.manage" in granted)
        if "admin" not in granted and permission not in granted and not implied: raise HTTPException(403, "Insufficient permission")
        return user
    return checker

@app.get("/api/health")
async def health(): return {"status":"ok"}

@app.get("/api/version")
async def app_version(): return {"version":read_version()}

OAUTH_STATE_COOKIE = "phoenix_oauth_state"

@app.get("/api/auth/login")
async def login(response: Response, target: str | None = None, silent: bool = False):
    # The state ties the Discord callback to this browser, so nobody can log a victim into their own account (login CSRF).
    state = secrets.token_urlsafe(24)
    response.set_cookie(OAUTH_STATE_COOKIE, state, httponly=True, secure=cfg.cookie_secure, samesite="lax", max_age=600, path="/api/auth")
    if target and target.startswith("/"):
        response.set_cookie("phoenix_target", target, httponly=True, secure=cfg.cookie_secure, samesite="lax", max_age=600, path="/api/auth")
    params = {"client_id":cfg.discord_client_id,"redirect_uri":cfg.discord_redirect_uri,"response_type":"code","scope":"identify guilds.members.read","state":state}
    if silent:
        params["prompt"] = "none"
    query = urlencode(params)
    return {"url": f"https://discord.com/oauth2/authorize?{query}"}

@app.get("/api/auth/callback")
@limiter.limit("10/minute")
async def callback(request: Request, code: str | None = None, state: str | None = None, db: AsyncSession = Depends(get_session)):
    expected = request.cookies.get(OAUTH_STATE_COOKIE)
    if not code or not state or not expected or not secrets.compare_digest(state, expected): raise HTTPException(400, "Login expired or was not started here. Please sign in again.")
    async with httpx.AsyncClient(timeout=10) as client:
        token = await client.post("https://discord.com/api/oauth2/token", data={"client_id":cfg.discord_client_id,"client_secret":cfg.discord_client_secret,"grant_type":"authorization_code","code":code,"redirect_uri":cfg.discord_redirect_uri})
        if token.status_code != 200: raise HTTPException(400, "Discord rejected the login. Please sign in again.")
        access = token.json()["access_token"]
        headers={"Authorization":f"Bearer {access}"}
        identity=(await client.get("https://discord.com/api/users/@me",headers=headers)).json()
        member_response=await client.get(f"https://discord.com/api/users/@me/guilds/{cfg.discord_guild_id}/member",headers=headers)
    if member_response.status_code != 200: raise HTTPException(403,"You must be in The Phoenix Order Discord server")
    roles=[int(r) for r in member_response.json().get("roles",[])]
    member=await db.get(Member,int(identity["id"]))
    if not member: raise HTTPException(403,"Your membership has not synchronized yet; please retry shortly.")
    # Immediately update member.discord_roles from Discord OAuth so newly granted Discord roles sync right away
    member.discord_roles = roles
    # Determine staff vs regular member and redirect to the right panel
    ranks=(await db.scalars(select(Rank).where(Rank.active.is_(True),Rank.discord_role_id.in_(roles)))).all()
    highest=max(ranks,key=lambda r:r.position,default=None)
    is_staff=bool(highest and highest.staff_access)
    login_action="staff_login" if is_staff else "member_login"
    target = request.cookies.get("phoenix_target")
    if target and target.startswith("/"):
        redirect_path = target
    else:
        redirect_path = "/command-center" if is_staff else "/member"
    # Audit the login — deliver_audit_logs routes staff_login/member_login to the login channel
    db.add(AuditLog(action=login_action,actor_id=int(identity["id"]),target_id=None,old_value=None,new_value={"username":identity.get("username"),"display_name":member.display_name,"rank":highest.name if highest else None,"is_staff":is_staff},reason="Discord OAuth login"))
    await db.commit()
    response=Response(status_code=302,headers={"Location":cfg.public_app_url+redirect_path})
    refresh_session_cookie(response, int(identity["id"]), roles)
    response.delete_cookie(OAUTH_STATE_COOKIE,path="/api/auth")
    response.delete_cookie("phoenix_target",path="/api/auth")
    return response

@app.post("/api/auth/logout")
async def logout():
    response=Response(status_code=204); response.delete_cookie("phoenix_session",path="/"); return response

# Official Mutiny Staff Discord Role Hierarchy (Discord Role ID -> Tier metadata)
MUTINY_STAFF_ROLES: dict[int, dict] = {
    1558914146249220167: {"key": "tmod", "role_id": "1558914146249220167", "name": "Trial Moderator", "short": "T-Mod", "level": 1, "can_ban": False, "can_train": False, "color": "teal"},
    1558914202746495088: {"key": "mod", "role_id": "1558914202746495088", "name": "Moderator", "short": "Mod", "level": 2, "can_ban": False, "can_train": False, "color": "cyan"},
    1558914208048091136: {"key": "smod", "role_id": "1558914208048091136", "name": "Senior Moderator", "short": "S-Mod", "level": 3, "can_ban": True, "can_train": True, "color": "blue"},
    1558914210761805884: {"key": "admin", "role_id": "1558914210761805884", "name": "Admin", "short": "Admin", "level": 4, "can_ban": True, "can_train": True, "color": "violet"},
    1558914213680775288: {"key": "sadmin", "role_id": "1558914213680775288", "name": "Senior Admin", "short": "Senior Admin", "level": 5, "can_ban": True, "can_train": True, "color": "orange"},
    1558914241141014548: {"key": "hadmin", "role_id": "1558914241141014548", "name": "Head Admin", "short": "Head Admin", "level": 6, "can_ban": True, "can_train": True, "color": "red"},
}

def resolve_mutiny_tier(member_roles: list[int], all_perms: set[str]) -> dict | None:
    held = [MUTINY_STAFF_ROLES[int(rid)] for rid in (member_roles or []) if str(rid).isdigit() and int(rid) in MUTINY_STAFF_ROLES]
    if held:
        best = max(held, key=lambda r: r["level"])
        return best
    if "admin" in all_perms:
        return {"key": "hadmin", "name": "Head Admin / Website Admin", "short": "Admin", "level": 6, "can_ban": True, "can_train": True, "color": "red"}
    if "mutiny.staff" in all_perms:
        return {"key": "tmod", "name": "Mutiny Staff", "short": "Staff", "level": 1, "can_ban": False, "can_train": False, "color": "teal"}
    return None

async def player_db_user(request: Request, db: AsyncSession = Depends(get_session)) -> dict:
    """Authorize Owner (1162838607220965377), or authorized staff by Discord ID, Steam ID, or setting toggles."""
    raw = request.cookies.get("phoenix_session")
    try:
        user = serializer.loads(raw, max_age=SESSION_MAX_AGE) if raw else None
    except BadSignature:
        user = None
    if not user:
        raise HTTPException(401, "Login required")

    uid = user.get("id")
    is_owner = bool(uid in OWNER_DISCORD_IDS)
    member = await db.get(Member, uid)
    if member:
        if member.username and member.username.lower() in {n.lower() for n in OWNER_DISCORD_NAMES}:
            is_owner = True
        if member.display_name and member.display_name.lower() in {n.lower() for n in OWNER_DISCORD_NAMES}:
            is_owner = True

    if is_owner:
        return {
            **user,
            "id": uid,
            "display_name": member.display_name if member else "TTVRecod",
            "is_owner": True,
            "is_admin": True,
            "permissions": {"admin", "members.read", "player_db.manage"},
        }

    if not member or member.left_at is not None:
        raise HTTPException(403, "Active community membership required")

    # Check delegated access
    pdb_access = await setting_value(db, "player_db_access")
    allowed_dids = {str(x) for x in pdb_access.get("allowed_discord_ids", [])}
    allowed_sids = {str(x) for x in pdb_access.get("allowed_steam_ids", [])}

    # Explicit Discord ID permission
    if str(uid) in allowed_dids:
        return {
            **user,
            "id": uid,
            "display_name": member.display_name or member.username or str(uid),
            "is_owner": False,
            "permissions": {"player_db.read", "player_db.write"},
        }

    # Explicit Steam ID permission
    if member.steam_id64 and str(member.steam_id64) in allowed_sids:
        return {
            **user,
            "id": uid,
            "display_name": member.display_name or member.username or str(uid),
            "is_owner": False,
            "permissions": {"player_db.read", "player_db.write"},
        }

    # Check allow_all_staff or allow_all_mutiny_staff
    member_roles = member.discord_roles or []
    ranks = (await db.scalars(select(Rank).where(Rank.active.is_(True), Rank.discord_role_id.in_(member_roles)))).all()
    highest = max(ranks, key=lambda r: r.position, default=None)
    is_phoenix_staff = bool(highest and highest.staff_access)

    mutiny_setting = await setting_value(db, "mutiny_staff")
    mutiny_role_ids = {int(x) for x in mutiny_setting.get("role_ids", []) if str(x).isdigit()} | set(MUTINY_STAFF_ROLES.keys())
    member_roles_set = {int(x) for x in member_roles if str(x).isdigit()}
    is_mutiny_staff = bool(mutiny_role_ids & member_roles_set)

    if pdb_access.get("allow_all_staff") and is_phoenix_staff:
        return {
            **user,
            "id": uid,
            "display_name": member.display_name or member.username or str(uid),
            "is_owner": False,
            "permissions": {"player_db.read", "player_db.write"},
        }

    if pdb_access.get("allow_all_mutiny_staff") and is_mutiny_staff:
        return {
            **user,
            "id": uid,
            "display_name": member.display_name or member.username or str(uid),
            "is_owner": False,
            "permissions": {"player_db.read", "player_db.write"},
        }

    raise HTTPException(403, "Access restricted to authorized Player Database staff")


async def fetch_steam_bans(steam_id64: str) -> dict:
    """Query live VAC ban and community ban status from Steam API."""
    if not cfg.steam_api_key or not re.match(r"^\d{17}$", steam_id64):
        return {
            "vac_banned": False,
            "community_banned": False,
            "number_of_vac_bans": 0,
            "days_since_last_ban": 0,
            "number_of_game_bans": 0,
            "economy_ban": "none",
        }
    try:
        async with httpx.AsyncClient(timeout=10) as client:
            res = await client.get(
                "https://api.steampowered.com/ISteamUser/GetPlayerBans/v1/",
                params={"key": cfg.steam_api_key, "steamids": steam_id64},
            )
            if res.status_code == 200:
                data = res.json().get("players", [])
                if data:
                    b = data[0]
                    return {
                        "vac_banned": b.get("VACBanned", False),
                        "community_banned": b.get("CommunityBanned", False),
                        "number_of_vac_bans": b.get("NumberOfVACBans", 0),
                        "days_since_last_ban": b.get("DaysSinceLastBan", 0),
                        "number_of_game_bans": b.get("NumberOfGameBans", 0),
                        "economy_ban": b.get("EconomyBan", "none"),
                    }
    except Exception:
        pass
    return {
        "vac_banned": False,
        "community_banned": False,
        "number_of_vac_bans": 0,
        "days_since_last_ban": 0,
        "number_of_game_bans": 0,
        "economy_ban": "none",
    }


@app.get("/api/auth/session")
async def auth_session(request: Request, response: Response, db: AsyncSession = Depends(get_session)):
    raw = request.cookies.get("phoenix_session")
    try: user = serializer.loads(raw, max_age=SESSION_MAX_AGE) if raw else None
    except BadSignature: user = None
    if not user: return {"logged_in": False}
    member = await db.get(Member, user["id"])
    if not member or member.left_at is not None: return {"logged_in": False}
    refresh_session_cookie(response, member.discord_id, member.discord_roles or [])
    ranks = (await db.scalars(select(Rank).where(Rank.active.is_(True), Rank.discord_role_id.in_(member.discord_roles or [])))).all()
    highest = max(ranks, key=lambda r: r.position, default=None)
    all_perms = set()
    for r in ranks:
        if r.permissions: all_perms.update(r.permissions)
    mutiny_setting = await setting_value(db, "mutiny_staff")
    mutiny_role_ids = {int(x) for x in mutiny_setting.get("role_ids", []) if str(x).isdigit()} | set(MUTINY_STAFF_ROLES.keys())
    member_roles_set = {int(x) for x in (member.discord_roles or []) if str(x).isdigit()}
    has_mutiny_role = bool(mutiny_role_ids & member_roles_set)
    is_owner = bool(
        member.discord_id in OWNER_DISCORD_IDS
        or (member.username and member.username.lower() in {n.lower() for n in OWNER_DISCORD_NAMES})
        or (member.display_name and member.display_name.lower() in {n.lower() for n in OWNER_DISCORD_NAMES})
    )
    is_mutiny_staff = bool("admin" in all_perms or "mutiny.staff" in all_perms or has_mutiny_role)

    # Check delegated player database permissions
    can_player_db = is_owner
    if not can_player_db:
        pdb_access = await setting_value(db, "player_db_access")
        is_phoenix_staff = bool(highest and highest.staff_access)
        if pdb_access.get("allow_all_staff") and is_phoenix_staff:
            can_player_db = True
        elif pdb_access.get("allow_all_mutiny_staff") and is_mutiny_staff:
            can_player_db = True
        elif str(member.discord_id) in [str(x) for x in pdb_access.get("allowed_discord_ids", [])]:
            can_player_db = True
        elif member.steam_id64 and str(member.steam_id64) in [str(x) for x in pdb_access.get("allowed_steam_ids", [])]:
            can_player_db = True

    return {
        "logged_in": True,
        "is_staff": bool(highest and highest.staff_access) or is_owner,
        "is_mutiny_staff": is_mutiny_staff or is_owner,
        "is_owner": is_owner,
        "can_player_db": can_player_db or is_owner,
        "discord_id": str(member.discord_id),
        "display_name": member.display_name,
        "username": member.username,
        "avatar_url": member.avatar_url,
    }

@app.get("/api/me")
async def me(response: Response, user: dict=Depends(current_user), db: AsyncSession=Depends(get_session)):
    member = await db.get(Member, user["id"])
    if member:
        refresh_session_cookie(response, member.discord_id, member.discord_roles or [])
    ranks = (await db.scalars(select(Rank).where(Rank.active.is_(True), Rank.discord_role_id.in_(member.discord_roles or [])))).all() if member else []
    highest = max(ranks, key=lambda r: r.position, default=None)
    return {
        "discord_id": str(user["id"]),
        "username": member.username if member else None,
        "display_name": member.display_name if member else None,
        "avatar_url": member.avatar_url if member else None,
        "joined_at": member.joined_at if member else None,
        "steam_id64": member.steam_id64 if member else None,
        "rank": {"name": highest.name, "position": highest.position, "role_id": str(highest.discord_role_id)} if highest else None,
        "permissions": list(user["permissions"]),
        "rank_position": user["rank_position"],
    }

# ---------------------------------------------------------------------------
# member_user — any active guild member (no staff rank required)
# ---------------------------------------------------------------------------
async def member_user(request: Request, db: AsyncSession = Depends(get_session)) -> dict:
    raw = request.cookies.get("phoenix_session")
    try: user = serializer.loads(raw, max_age=SESSION_MAX_AGE) if raw else None
    except BadSignature: user = None
    if not user: raise HTTPException(401, "Login required")
    member = await db.get(Member, user["id"])
    if not member or member.left_at is not None: raise HTTPException(403, "You must be an active Phoenix Order member")
    ranks = (await db.scalars(select(Rank).where(Rank.active.is_(True), Rank.discord_role_id.in_(member.discord_roles or [])))).all()
    highest = max(ranks, key=lambda r: r.position, default=None)
    is_staff = bool(highest and highest.staff_access)
    return {**user, "is_staff": is_staff, "rank_name": highest.name if highest else None, "rank_position": highest.position if highest else 0, "permissions": set(highest.permissions or []) if highest else set()}

# console_member — the tray app, paired with a token (Authorization: Bearer po_...); only the console-* routes accept it
async def console_member(request: Request, db: AsyncSession = Depends(get_session)) -> Member:
    auth = request.headers.get("authorization", "")
    member = await db.scalar(select(Member).where(Member.console_token_hash == hash_token(auth[7:].strip()), Member.left_at.is_(None))) if auth.startswith("Bearer ") else None
    if not member: raise HTTPException(401, "Invalid or revoked token")
    return member

# bearer_or_member — the tray (Bearer) or the logged-in browser (cookie); for the few routes both use
async def bearer_or_member(request: Request, db: AsyncSession = Depends(get_session)) -> Member:
    if request.headers.get("authorization", "").startswith("Bearer "): return await console_member(request, db)
    return await db.get(Member, (await member_user(request, db))["id"])

# ---------------------------------------------------------------------------
# Member panel routes — /api/member/*
# ---------------------------------------------------------------------------

@app.get("/api/member/me")
async def member_me(response: Response, user: dict=Depends(member_user), db: AsyncSession=Depends(get_session)):
    m=await db.get(Member,user["id"])
    if not m: raise HTTPException(404,"Member not found")
    refresh_session_cookie(response, m.discord_id, m.discord_roles or [])
    ranks=(await db.scalars(select(Rank).where(Rank.active.is_(True)))).all()
    current=max((r for r in ranks if r.discord_role_id in (m.discord_roles or [])),key=lambda r:r.position,default=None)
    loa=await db.scalar(select(Loa).where(Loa.member_id==user["id"],Loa.active.is_(True)))
    return {"discord_id":str(m.discord_id),"username":m.username,"display_name":m.display_name,"avatar_url":m.avatar_url,"joined_at":m.joined_at,"steam_id64":m.steam_id64,"game_name":m.game_name,"status":m.status,"rank":{"name":current.name,"role_id":str(current.discord_role_id),"position":current.position} if current else None,"is_staff":user["is_staff"],"active_loa":{"id":loa.id,"reason":loa.reason,"starts_at":loa.starts_at,"ends_at":loa.ends_at} if loa else None}

@app.get("/api/member/roster")
async def member_roster(q: str="", user: dict=Depends(member_user), db: AsyncSession=Depends(get_session)):
    query=select(Member).where(Member.left_at.is_(None))
    if q: query=query.where((Member.display_name.ilike(f"%{q[:100]}%"))|(Member.username.ilike(f"%{q[:100]}%")))
    rows=(await db.scalars(query.order_by(Member.display_name).limit(250))).all()
    ranks=(await db.scalars(select(Rank).where(Rank.active.is_(True)))).all()
    loa_ids=set((await db.scalars(select(Loa.member_id).where(Loa.active.is_(True)))).all())
    result=[]
    for m in rows:
        current=max((r for r in ranks if r.discord_role_id in (m.discord_roles or [])),key=lambda r:r.position,default=None)
        result.append({"discord_id":str(m.discord_id),"display_name":m.display_name,"username":m.username,"game_name":m.game_name,"avatar_url":m.avatar_url,"status":m.status or ("online" if m.is_online else "offline"),"rank":{"name":current.name,"position":current.position,"role_id":str(current.discord_role_id)} if current else None,"on_loa":m.discord_id in loa_ids})
    # Highest rank first; within a rank, who is around first (online, idle, dnd, offline), then by name.
    activity={"online":0,"idle":1,"dnd":2}
    return sorted(result,key=lambda r:(-(r["rank"]["position"] if r["rank"] else -1),activity.get(r["status"],3),(r["display_name"] or "").casefold()))

def _format_tenure(days: int) -> str:
    if days >= 365:
        y, rem = divmod(days, 365)
        m = rem // 30
        return f"{y}y {m}m" if m else f"{y}y"
    if days >= 30:
        m, d = divmod(days, 30)
        return f"{m}m {d}d" if d else f"{m}m"
    return f"{days}d"

def _veteran_badge(days: int) -> dict:
    if days >= 365: return {"label": "1Y+ Order Legend", "color": "red"}
    if days >= 180: return {"label": "6M+ Elder Phoenix", "color": "orange"}
    if days >= 90: return {"label": "3M+ Vanguard Veteran", "color": "yellow"}
    if days >= 30: return {"label": "1M+ Sworn Member", "color": "teal"}
    return {"label": "Initiate", "color": "gray"}

@app.get("/api/member/hall-of-fame")
async def member_hall_of_fame(user: dict=Depends(member_user), db: AsyncSession=Depends(get_session)):
    now = datetime.now(timezone.utc)
    rows = (await db.scalars(select(Member).where(Member.left_at.is_(None)).order_by(Member.display_name).limit(300))).all()
    ranks = (await db.scalars(select(Rank).where(Rank.active.is_(True)))).all()
    discord_roles = {r.discord_role_id: r for r in (await db.scalars(select(DiscordRole))).all()}
    loa_ids = set((await db.scalars(select(Loa.member_id).where(Loa.active.is_(True)))).all())

    # Weekly & 90-day game alerts (excluding staff sits)
    since, _ = await counters_since(db)
    if since.tzinfo is None:
        since = since.replace(tzinfo=timezone.utc)
    alert_rows = (await db.scalars(
        select(GameAlert).where(
            GameAlert.kind != "sit",
            GameAlert.created_at >= now - timedelta(days=90),
        )
    )).all()

    stats_by_member: dict[int, dict] = {}
    for a in alert_rows:
        created = a.created_at if a.created_at.tzinfo else a.created_at.replace(tzinfo=timezone.utc)
        is_this_week = created >= since
        for rep_id in (a.reporters or []):
            st = stats_by_member.setdefault(int(rep_id), {
                "turf": 0, "defense": 0, "kills": 0, "payouts": 0, "weekly_reports": 0, "total_reports": 0,
            })
            if a.kind in ("territory", "turfwar", "turf_won"):
                st["turf"] += 1
            elif a.kind in ("scanner", "raid"):
                st["defense"] += 1
            elif a.kind == "kill":
                st["kills"] += 1
            elif a.kind == "payout":
                st["payouts"] += 1
            if a.kind in game_alerts.COUNTED:
                st["total_reports"] += 1
                if is_this_week:
                    st["weekly_reports"] += 1

    # Meeting attendance counts
    meeting_rows = (await db.execute(
        select(MeetingForm.member_id, func.count())
        .where(MeetingForm.attendance == "yes")
        .group_by(MeetingForm.member_id)
    )).all()
    meetings_by_member = {int(mid): int(cnt) for mid, cnt in meeting_rows}

    entries = []
    for m in rows:
        m_role_ids = [int(x) for x in (m.discord_roles or []) if str(x).isdigit()]
        held_ranks = [r for r in ranks if r.discord_role_id in m_role_ids]
        current = max(held_ranks, key=lambda r: r.position, default=None)
        held_discord_roles = [
            {"id": str(rid), "name": discord_roles[rid].name, "color": discord_roles[rid].color}
            for rid in m_role_ids if rid in discord_roles and discord_roles[rid].name != "@everyone"
        ]
        has_gang_role = bool(current is not None or len(held_discord_roles) > 0)
        has_official_rank = current is not None
        role_tier = 2 if has_official_rank else (1 if has_gang_role else 0)

        joined_dt = None
        days_in_gang = 0
        if m.joined_at:
            joined_dt = m.joined_at if m.joined_at.tzinfo else m.joined_at.replace(tzinfo=timezone.utc)
            days_in_gang = max(0, (now - joined_dt).days)

        st = stats_by_member.get(m.discord_id, {
            "turf": 0, "defense": 0, "kills": 0, "payouts": 0, "weekly_reports": 0, "total_reports": 0,
        })
        meetings_attended = meetings_by_member.get(m.discord_id, 0)
        rank_pos = current.position if current else 0

        # Prestige score prioritizes Gang Role holders, Time in Gang, Rank Authority, Combat/Turf/Defense, and Meetings
        prestige_score = (
            (300 if has_official_rank else (120 if has_gang_role else 0))
            + (rank_pos * 6)
            + (days_in_gang * 2)
            + (st["turf"] * 25)
            + (st["defense"] * 20)
            + (st["kills"] * 10)
            + (st["payouts"] * 15)
            + (meetings_attended * 40)
        )
        weekly_score = (
            (150 if has_official_rank else (60 if has_gang_role else 0))
            + (rank_pos * 2)
            + (st["weekly_reports"] * 30)
            + (st["turf"] * 10)
            + (st["defense"] * 10)
            + (meetings_attended * 20)
            + min(days_in_gang, 90)
        )

        entries.append({
            "discord_id": str(m.discord_id),
            "display_name": m.display_name,
            "username": m.username,
            "game_name": m.game_name,
            "avatar_url": m.avatar_url,
            "status": m.status or ("online" if m.is_online else "offline"),
            "on_loa": m.discord_id in loa_ids,
            "joined_at": joined_dt.isoformat() if joined_dt else None,
            "days_in_gang": days_in_gang,
            "tenure_label": _format_tenure(days_in_gang),
            "veteran_badge": _veteran_badge(days_in_gang),
            "has_gang_role": has_gang_role,
            "has_official_rank": has_official_rank,
            "role_tier": role_tier,
            "rank": {
                "name": current.name,
                "position": current.position,
                "role_id": str(current.discord_role_id),
                "staff_access": bool(current.staff_access),
            } if current else None,
            "discord_roles": held_discord_roles[:4],
            "stats": {
                "turf": st["turf"],
                "defense": st["defense"],
                "kills": st["kills"],
                "payouts": st["payouts"],
                "weekly_reports": st["weekly_reports"],
                "total_reports": st["total_reports"],
                "combat_total": st["turf"] + st["defense"] + st["kills"],
                "meetings_attended": meetings_attended,
            },
            "prestige_score": prestige_score,
            "weekly_score": weekly_score,
        })

    # Always prioritize members with gang roles first (role_tier desc), then by Prestige Score
    entries.sort(key=lambda x: (-x["role_tier"], -x["prestige_score"], -x["days_in_gang"], (x["display_name"] or "").casefold()))
    for idx, item in enumerate(entries, start=1):
        item["overall_rank"] = idx

    # Pool of members with gang roles for MVP Spotlight Podium (fallback to all entries if none)
    gang_pool = [e for e in entries if e["has_gang_role"]] or entries

    mvp_overall = max(gang_pool, key=lambda x: (x["role_tier"], x["prestige_score"], x["days_in_gang"]), default=None)
    mvp_veteran = max(gang_pool, key=lambda x: (x["role_tier"], x["days_in_gang"], x["prestige_score"]), default=None)
    mvp_warlord = max(gang_pool, key=lambda x: (x["role_tier"], x["stats"]["combat_total"], x["stats"]["weekly_reports"], x["prestige_score"]), default=None)
    mvp_command = max(gang_pool, key=lambda x: (x["role_tier"], (x["rank"]["position"] if x["rank"] else 0), x["stats"]["meetings_attended"], x["days_in_gang"]), default=None)

    return {
        "generated_at": now.isoformat(),
        "weekly_since": since.isoformat(),
        "total_members": len(entries),
        "gang_role_members": len([e for e in entries if e["has_gang_role"]]),
        "spotlights": {
            "overall_mvp": mvp_overall,
            "longest_veteran": mvp_veteran,
            "combat_champion": mvp_warlord,
            "command_prestige": mvp_command,
        },
        "members": entries,
    }

@app.get("/api/member/loa")
async def member_loa_history(user: dict=Depends(member_user), db: AsyncSession=Depends(get_session)):
    rows=(await db.scalars(select(Loa).where(Loa.member_id==user["id"]).order_by(Loa.created_at.desc()))).all()
    return [{"id":r.id,"reference":f"PO-LOA-{r.id:06d}","reason":r.reason,"starts_at":r.starts_at,"ends_at":r.ends_at,"active":r.active,"created_at":r.created_at} for r in rows]

class MemberLoaRequest(BaseModel):
    reason: str = Field(min_length=3, max_length=1000)
    starts_at: datetime
    ends_at: datetime

@app.post("/api/member/loa", status_code=202)
@limiter.limit("5/minute")
async def member_submit_loa(request: Request, data: MemberLoaRequest, user: dict=Depends(member_user), db: AsyncSession=Depends(get_session)):
    if data.starts_at.tzinfo is None or data.ends_at.tzinfo is None or data.ends_at<=data.starts_at: raise HTTPException(422,"LOA dates must include a timezone and end after the start")
    member=await db.get(Member,user["id"])
    if not member or member.left_at is not None: raise HTTPException(404,"Active Discord member not found")
    existing=await db.scalar(select(Loa.id).where(Loa.member_id==user["id"],Loa.active.is_(True)))
    if existing: raise HTTPException(409,"You already have an active LOA")
    action=ManagedAction(action="loa_create",actor_id=user["id"],target_id=user["id"],payload={"reason":data.reason,"starts_at":data.starts_at.isoformat(),"ends_at":data.ends_at.isoformat()})
    db.add(action); await db.flush(); action_id=action.id
    db.add(AuditLog(action="member_loa_request",actor_id=user["id"],target_id=user["id"],old_value=None,new_value={"reason":data.reason,"starts_at":data.starts_at.isoformat(),"ends_at":data.ends_at.isoformat()},reason=f"Member self-submitted LOA: {data.reason[:200]}"))
    await db.commit()
    return {"accepted":True,"action_id":action_id}

@app.get("/api/member/announcements")
async def member_announcements_list(user: dict=Depends(member_user), db: AsyncSession=Depends(get_session)):
    rows=(await db.scalars(select(Announcement).where(Announcement.published.is_(True),Announcement.kind!="meeting").order_by(Announcement.published_at.desc()).limit(50))).all()
    return [{"id":r.id,"title":r.title,"body":r.body,"kind":r.kind,"published_at":r.published_at} for r in rows]

@app.get("/api/member/meetings")
async def member_meetings_list(user: dict=Depends(member_user), db: AsyncSession=Depends(get_session)):
    rows=(await db.scalars(select(Announcement).where(Announcement.published.is_(True),Announcement.kind=="meeting").order_by(Announcement.published_at.desc()).limit(20))).all()
    return [{"id":r.id,"title":r.title,"body":r.body,"details":r.details,"published_at":r.published_at} for r in rows]

@app.get("/api/member/ranks")
async def member_ranks(user: dict=Depends(member_user), db: AsyncSession=Depends(get_session)):
    rows=(await db.scalars(select(Rank).where(Rank.active.is_(True)).order_by(Rank.position.desc()))).all()
    return [{"role_id":str(r.discord_role_id),"name":r.name,"position":r.position,"staff_access":r.staff_access} for r in rows]

@app.get("/api/member/audits")
async def member_audits(user: dict=Depends(member_user), db: AsyncSession=Depends(get_session)):
    rows=(await db.scalars(select(AuditLog).where(or_(AuditLog.actor_id==user["id"],AuditLog.target_id==user["id"])).order_by(AuditLog.created_at.desc()).limit(100))).all()
    return [{"id":r.reference,"action":r.action,"reason":r.reason,"at":r.created_at,"old":r.old_value,"new":r.new_value} for r in rows]


# ---------------------------------------------------------------------------
# Game alerts — reported by members' browsers, posted to Discord once by the bot
# ---------------------------------------------------------------------------
class GameAlertReport(BaseModel):
    kind: Literal["scanner", "territory", "turfwar", "payout", "turf_won"]
    num: str | None = Field(default=None, pattern=r"^\d{1,4}$")
    who: str | None = Field(default=None, min_length=1, max_length=100)
    job: str | None = Field(default=None, max_length=100)
    name: str | None = Field(default=None, min_length=1, max_length=100)
    amount: int | None = Field(default=None, ge=1, le=10**12)
    tax: float = Field(default=0, ge=0, le=100)
    tip: bool = False

class KillReport(BaseModel):
    killer: str = Field(min_length=1, max_length=100)
    victim: str = Field(min_length=1, max_length=100)
    weapon: str = Field(default="", max_length=100)

class GameName(BaseModel):
    game_name: str | None = Field(default=None, max_length=100)

async def gang_game_names(db: AsyncSession) -> set[str]:
    """Active members' in-game names, casefolded."""
    return {game_alerts.clean_name(n).casefold() for n in (await db.scalars(select(Member.game_name).where(Member.left_at.is_(None),Member.game_name.is_not(None)))).all() if n}

async def open_round(db: AsyncSession, member_id: int) -> tuple[PayoutRound, bool]:
    """The member's open payout round, created on the spot when there is none. Returns (round, created)."""
    row=await db.scalar(select(PayoutRound).where(PayoutRound.member_id==member_id,PayoutRound.closed_at.is_(None)))
    if row: return row,False
    row=PayoutRound(member_id=member_id,tax_rate=0,share=True); db.add(row); await db.flush()
    return row,True

def _ignored_list(row: PayoutRound) -> list[dict]:
    v=json.loads(row.last_ignored_payment) if row.last_ignored_payment else []
    return v if isinstance(v,list) else [v]  # old rows hold one object


async def store_game_alert(db: AsyncSession, kind: str, info: dict, reporter: int, at: datetime | None=None, in_round: bool=False) -> dict:
    """Save a report, or add the reporter to the same event reported moments ago by someone else.

    `at` is set for events read later from an old console log: their time is only estimated, so they merge with
    the same event within HISTORY_SLACK either side, and they are stored so the bot never posts them.

    For withdrawal and payment kinds, also stores in payout round tables.
    """
    # Handle withdrawals and payments: store in payout round tables
    if kind in ("withdrawal", "payment"):
        if at: return {"id":0,"ignored":True}  # history line (re-read): never counted in the open round
        now=at or datetime.now(timezone.utc)
        round_row,started=await open_round(db,reporter)
        if kind == "withdrawal":
            db.add(PayoutWithdrawal(round_id=round_row.id,source=info["src"],amount=info["amount"],withdrawn_at=now))
        else:  # payment: only counts when it equals the copied /give amount
            if not (round_row.copied_amount and info["amount"] == round_row.copied_amount):
                reason="mismatch" if round_row.copied_amount else "no-copy"
                ts=int(now.timestamp()*1000)
                ign=_ignored_list(round_row)
                same=next((x for x in ign if x.get("name","").casefold()==info["name"].casefold() and x.get("amount")==info["amount"] and 0<=ts-x.get("ts",0)<15000),None)
                if same: same.update(reason=reason,expected=round_row.copied_amount)  # tray and browser saw the same line: one entry (keeps its ts), so the web counts it once
                else: ign=[*ign,{"name":info["name"],"amount":info["amount"],"reason":reason,"expected":round_row.copied_amount,"ts":ts}][-20:]
                round_row.last_ignored_payment=json.dumps(ign)
                await db.commit(); return {"id":0,"ignored":True,"reason":"No copied amount matches this payment","round_started":started}
            tax=round_row.tax_rate or 0; share=round_row.share
            db.add(PayoutPayment(round_id=round_row.id,payer_name=info["name"],amount=info["amount"],matched_at=now,tax=tax))
            # a recorded payment closes this player's collection: withdrawals and the copied amount reset, payouts stay
            await db.execute(update(PayoutWithdrawal).where(PayoutWithdrawal.round_id==round_row.id,PayoutWithdrawal.settled_at.is_(None)).values(settled_at=now))
            round_row.copied_amount=None
            ts=int(now.timestamp()*1000)  # only the queued copy of THIS line goes (same name+amount, seen moments ago); older unmatched payments stay
            rest=[x for x in _ignored_list(round_row) if not (x.get("name","").casefold()==info["name"].casefold() and x.get("amount")==info["amount"] and 0<=ts-x.get("ts",0)<15000)]
            round_row.last_ignored_payment=json.dumps(rest) if rest else None
            if share: await db.execute(update(PayoutRound).where(PayoutRound.id==round_row.id).values(report_dirty=True))  # explicit UPDATE: an ORM assign emits nothing if the session already holds True
            await db.commit()
            if share: await store_game_alert(db,"payout",{"name":info["name"],"amount":info["amount"],"tax":tax,"tip":info.get("tip",False)},reporter,in_round=True)
            return {"id":0,"duplicate":False,"round_started":started}
        await db.commit(); return {"id":0,"duplicate":False,"round_started":started}

    key=game_alerts.dedup_key(kind,info,reporter)
    if db.bind.dialect.name=="postgresql":  # two members reporting the same event at the same moment must not both create it
        await db.execute(text("select pg_advisory_xact_lock(hashtext(:key))"),{"key":key})
    now=at or datetime.now(timezone.utc)
    window=timedelta(seconds=game_alerts.WINDOWS[kind])
    if at and kind!="sit": window=max(window,game_alerts.HISTORY_SLACK)
    existing=await db.scalar(select(GameAlert).where(GameAlert.dedup_key==key,GameAlert.created_at>=now-window,GameAlert.created_at<=now+(window if at else timedelta(0)))
                             .order_by(GameAlert.id.desc()).limit(1))
    if existing:
        if reporter not in existing.reporters: existing.reporters=[*existing.reporters,reporter]
        await db.commit(); return {"id":existing.id,"duplicate":True}
    row=GameAlert(kind=kind,dedup_key=key,details=info,reporter_id=reporter,reporters=[reporter],created_at=now)
    if at: row.attempts,row.error=3,game_alerts.HISTORY_NOTE  # the bot only takes rows with attempts < 3
    if in_round: row.posted_at=now  # feed row only: the round's report message is edited instead
    db.add(row); await db.commit()
    return {"id":row.id,"duplicate":False}

async def store_kill(db: AsyncSession, info: dict, reporter: int, at: datetime | None=None) -> dict:
    """Keep a kill only during a raid or turf fight and when it involves whoever tripped a scanner or one of our members."""
    now=at or datetime.now(timezone.utc)
    recent=(await db.execute(select(GameAlert.kind,GameAlert.details).where(GameAlert.kind.in_(["scanner","territory","turfwar"]),
                                                                           GameAlert.created_at>=now-game_alerts.RAID_GAP,GameAlert.created_at<=now))).all()
    if any(kind in ("territory","turfwar") for kind,_ in recent): return await store_game_alert(db,"kill",info,reporter,at)  # turf fight: keep every kill
    trippers={d["who"].casefold() for kind,d in recent if kind=="scanner"}
    names={info["killer"].casefold(),info["victim"].casefold()}
    gang=await gang_game_names(db)
    if not recent or not names&(trippers|gang): return {"ignored":True}
    result=await store_game_alert(db,"kill",info,reporter,at)
    # Whoever tripped the scanner just killed one of ours: raid alert in gang chat (merged per raider, so no spam).
    if not result["duplicate"] and info["killer"].casefold() in trippers and info["victim"].casefold() in gang and info["killer"].casefold() not in gang:
        await store_game_alert(db,"raid",info,reporter,at)
    return result

async def store_event(db: AsyncSession, kind: str, info: dict, reporter: int, at: datetime | None=None) -> dict:
    """Kills go through the raid filter, event lines go to event_log, everything else is merged by store_game_alert."""
    if kind.startswith("event_"): return await store_event_log(db,kind,info,reporter,at)
    return await (store_kill(db,info,reporter,at) if kind=="kill" else store_game_alert(db,kind,info,reporter,at))

EVENT_KEEP=timedelta(days=30)
async def store_event_log(db: AsyncSession, kind: str, info: dict, reporter: int, at: datetime | None=None) -> dict:
    """Save an event line unless the same one was seen moments ago (any reporter); prunes rows older than EVENT_KEEP."""
    key=game_alerts.dedup_key(kind,info,reporter)
    if db.bind.dialect.name=="postgresql": await db.execute(text("select pg_advisory_xact_lock(hashtext(:key))"),{"key":key})
    now=at or datetime.now(timezone.utc)
    window=timedelta(seconds=game_alerts.EVENT_WINDOW)
    if at: window=max(window,game_alerts.HISTORY_SLACK)
    existing=await db.scalar(select(EventLog.id).where(EventLog.dedup_key==key,EventLog.at>=now-window,EventLog.at<=now+(window if at else timedelta(0))).limit(1))
    if existing: return {"id":existing,"duplicate":True}
    await db.execute(delete(EventLog).where(EventLog.at<datetime.now(timezone.utc)-EVENT_KEEP))
    row=EventLog(kind=kind,event_name=info.get("name"),player=info.get("player"),dedup_key=key,at=now,reporter_id=reporter)
    db.add(row); await db.commit()
    return {"id":row.id,"duplicate":False}

@app.get("/api/member/events/recent")
@limiter.limit("30/minute")
async def recent_events(request: Request, limit: int=5, user: dict=Depends(member_user), db: AsyncSession=Depends(get_session)):
    rows=(await db.scalars(select(EventLog).where(EventLog.at>=datetime.now(timezone.utc)-EVENT_KEEP).order_by(EventLog.at,EventLog.id))).all()
    utc=lambda d: d if d.tzinfo else d.replace(tzinfo=timezone.utc)  # sqlite drops tz
    sessions=game_alerts.event_sessions([{"kind":r.kind,"event_name":r.event_name,"player":r.player,"at":utc(r.at)} for r in rows])[:max(1,min(limit,20))]
    return sessions

@app.post("/api/member/game-alerts")
@limiter.limit("60/minute")
async def report_game_alert(request: Request, data: GameAlertReport, user: dict=Depends(member_user), db: AsyncSession=Depends(get_session)):
    try: info=game_alerts.details(data.kind,data.num,data.who,data.job,data.name,data.amount,data.tax,data.tip)
    except ValueError as exc: raise HTTPException(422,str(exc))
    return await store_game_alert(db,data.kind,info,user["id"])

# Kills have their own endpoint and limit, so a busy fight can never use up the budget scanner alerts need.
@app.post("/api/member/game-kills")
@limiter.limit("120/minute")
async def report_game_kill(request: Request, data: KillReport, user: dict=Depends(member_user), db: AsyncSession=Depends(get_session)):
    info=game_alerts.details("kill",None,data.killer,None,None,None,0,False,data.victim,data.weapon)
    return await store_kill(db,info,user["id"])

class HistoryEvent(BaseModel):
    kind: Literal["scanner", "territory", "turfwar", "kill", "sit", "turf_won"]
    at: datetime
    num: str | None = Field(default=None, pattern=r"^\d{1,4}$")
    who: str | None = Field(default=None, min_length=1, max_length=100)  # scanner tripper, or the killer
    job: str | None = Field(default=None, max_length=100)
    name: str | None = Field(default=None, min_length=1, max_length=100)
    victim: str | None = Field(default=None, min_length=1, max_length=100)
    weapon: str | None = Field(default=None, max_length=100)

class LogCursor(BaseModel):
    """Where the member's browser finished reading console.log: byte offset, a hash of the bytes before it, and when."""
    offset: int = Field(ge=0)
    tail: str = Field(pattern=r"^[0-9a-f]{64}$")
    at: datetime

class LogHistory(BaseModel):
    events: list[HistoryEvent] = Field(max_length=500)
    cursor: LogCursor | None = None

async def save_log_cursor(db: AsyncSession, member_id: int, cursor: LogCursor) -> None:
    key=f"log_cursor:{member_id}"; row=await db.get(Setting,key)
    value=cursor.model_dump(mode="json")
    if row is None: db.add(Setting(key=key,value=value))
    else: row.value=value

@app.get("/api/member/log-cursor")
async def my_log_cursor(user: dict=Depends(member_user), db: AsyncSession=Depends(get_session)):
    row=await db.get(Setting,f"log_cursor:{user['id']}")
    return row.value if row else {}

@app.put("/api/member/log-cursor")
@limiter.limit("30/minute")
async def put_log_cursor(request: Request, data: LogCursor, user: dict=Depends(member_user), db: AsyncSession=Depends(get_session)):
    await save_log_cursor(db,user["id"],data); await db.commit(); return {"ok":True}

# Lines written while the website was not connected, read on the next connect: saved for the stats, never posted or pinged.
@app.post("/api/member/game-history")
@limiter.limit("30/minute")
async def report_game_history(request: Request, data: LogHistory, user: dict=Depends(member_user), db: AsyncSession=Depends(get_session)):
    now=datetime.now(timezone.utc); saved=0; by_kind:dict[str,dict]={}
    for ev in sorted(data.events,key=lambda e:e.at):
        c=by_kind.setdefault(ev.kind,{"saved":0,"dup":0,"old":0,"ignored":0})
        at=min(ev.at.astimezone(timezone.utc) if ev.at.tzinfo else ev.at.replace(tzinfo=timezone.utc),now)
        if at<now-game_alerts.HISTORY_MAX_AGE: c["old"]+=1; continue
        try: result=await store_event(db,ev.kind,game_alerts.details(ev.kind,ev.num,ev.who,ev.job,ev.name,None,0,False,ev.victim,ev.weapon),user["id"],at)
        except ValueError: c["ignored"]+=1; continue
        if result.get("ignored"): c["ignored"]+=1
        elif result.get("duplicate"): c["dup"]+=1
        else: c["saved"]+=1; saved+=1
    if data.cursor: await save_log_cursor(db,user["id"],data.cursor)
    await db.commit(); return {"saved":saved,"by_kind":by_kind}

# Tray app pairing: the token is shown once, only its sha256 is kept. A new one replaces (revokes) the old one.
@app.get("/api/member/download-tray-app")
async def download_tray_app(user: dict=Depends(member_user)):
    p = Path(os.environ.get("TRAY_EXE_PATH") or Path(__file__).resolve().parents[2] / "tray" / "dist" / "phoenix_tray.exe")
    if not p.is_file(): raise HTTPException(404, "Tray app not available")
    return FileResponse(p, media_type="application/octet-stream", filename="phoenix_tray.exe")  # sets Content-Disposition: attachment


@app.get("/api/member/console-token")
async def console_token_status(user: dict=Depends(member_user), db: AsyncSession=Depends(get_session)):
    return {"has_token": bool((await db.get(Member,user["id"])).console_token_hash)}

@app.post("/api/member/console-token")
@limiter.limit("10/minute")
async def console_token_create(request: Request, user: dict=Depends(member_user), db: AsyncSession=Depends(get_session)):
    token="po_"+secrets.token_urlsafe(32); m=await db.get(Member,user["id"])
    m.console_token_hash=hash_token(token); m.console_token_created_at=datetime.now(timezone.utc); await db.commit()
    return {"token":token}

@app.delete("/api/member/console-token")
async def console_token_revoke(user: dict=Depends(member_user), db: AsyncSession=Depends(get_session)):
    m=await db.get(Member,user["id"]); m.console_token_hash=None; m.console_token_created_at=None; await db.commit()
    return {"has_token":False}

class ConsoleHeartbeat(BaseModel):
    model_config = ConfigDict(extra="forbid")
    app_version: str = Field(max_length=50)
    state: Literal["waiting","connected","error","paused"]
    gmod_running: StrictBool
    re_read_done: StrictBool = False  # tray finished a requested re-read: clears the flag

@app.post("/api/member/console-heartbeat")
@limiter.limit("6/minute")
async def console_heartbeat(request: Request, data: ConsoleHeartbeat, member: Member=Depends(console_member), db: AsyncSession=Depends(get_session)):
    member.last_seen_at=datetime.now(timezone.utc); member.last_state=data.state; member.gmod_running=data.gmod_running; member.app_version=data.app_version
    pending=(await db.scalars(select(PayoutRound).where(PayoutRound.member_id==member.discord_id,PayoutRound.re_read_requested_at.is_not(None)))).all()  # open or closed round: the flag survives a round close
    if data.re_read_done:
        for r in pending: r.re_read_requested_at=None
        pending=[]
    await db.commit()
    return {"ok":True,"re_read":bool(pending)}

@app.post("/api/member/console-test")
@limiter.limit("10/minute")
async def console_test(request: Request, member: Member=Depends(console_member), db: AsyncSession=Depends(get_session)):
    now=datetime.now(timezone.utc); member.last_test_at=now; await db.commit()  # records only: no alert, no Discord post, no ingest
    return {"ok":True,"at":now.isoformat()}

@app.get("/api/member/console-status")
async def console_status(user: dict=Depends(member_user), db: AsyncSession=Depends(get_session)):
    m=await db.get(Member,user["id"]); seen=m.last_seen_at
    if seen and seen.tzinfo is None: seen=seen.replace(tzinfo=timezone.utc)  # sqlite drops tz
    iso=lambda d: (d if d.tzinfo else d.replace(tzinfo=timezone.utc)).isoformat() if d else None
    return {"has_token":bool(m.console_token_hash),"connected":bool(seen and datetime.now(timezone.utc)-seen<timedelta(seconds=90)),"last_seen_at":iso(seen),"state":m.last_state,"gmod_running":m.gmod_running,"app_version":m.app_version,"last_test_at":iso(m.last_test_at)}

@app.get("/api/member/console-filter-rules")
@limiter.limit("30/minute")
@limiter.limit("120/minute", key_func=get_remote_address)
async def console_filter_rules(request: Request, member: Member=Depends(bearer_or_member)):
    headers={"ETag":f'"{game_alerts.RULES_VERSION}"'}
    if request.headers.get("if-none-match","").strip('"')==game_alerts.RULES_VERSION: return Response(status_code=304,headers=headers)
    return JSONResponse({"version":game_alerts.RULES_VERSION,"contains":game_alerts.CONSOLE_RULES},headers=headers)

class ConsoleLine(BaseModel):
    at: int | None = None  # unix seconds the tray read the line (None = just now)
    text: str = Field(max_length=1000)

class ConsoleIngest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    sent_at: int
    rules_version: str = Field(max_length=64)
    lines: list[ConsoleLine] = Field(max_length=500)

CONSOLE_LIVE_AGE=60  # seconds; older lines are history: saved for stats, never posted
def console_body_limit(request: Request):
    if int(request.headers.get("content-length") or 0)>256*1024: raise HTTPException(413,"Batch too large")  # ponytail: chunked bodies carry no length; web/nginx.conf caps those (256k on console-ingest)

def tray_live(member: Member) -> bool:
    """The tray heartbeat is fresh and connected: it owns storing the lines."""
    seen=member.last_seen_at
    if not seen: return False
    if seen.tzinfo is None: seen=seen.replace(tzinfo=timezone.utc)  # sqlite drops tz
    return datetime.now(timezone.utc)-seen<timedelta(seconds=90) and member.last_state=="connected"

async def ingest_lines(db: AsyncSession, member: Member, sent_at: int, lines: list[ConsoleLine], store: bool=True) -> dict:
    """Parse and (when `store`) save console lines. Ages are measured against sent_at, so a wrong PC clock does not matter.

    Returns the totals plus one event per recognised line: {kind,text,status,info,at}, status one of
    saved|dup|ignored|history|old|tray. Clients render these; none of them parses lines.
    """
    now=datetime.now(timezone.utc); saved=dup=ignored=0; by_kind: dict[str,dict]={}; events: list[dict]=[]
    for line in lines:
        if store:
            p_ev = parse_player_line(line.text)
            if p_ev:
                age = sent_at - line.at if line.at is not None else 0
                ev_at = now - timedelta(seconds=age) if age > CONSOLE_LIVE_AGE else now
                try:
                    await ingest_player_event(db, p_ev, reporter_id=member.discord_id, at=ev_at)
                except Exception:
                    pass
        ev=game_alerts.parse_line(line.text)
        if not ev: ignored+=1; continue
        kind,info=ev["kind"],ev["info"]; k=by_kind.setdefault(kind,{"saved":0,"dup":0,"old":0,"ignored":0})
        age=sent_at-line.at if line.at is not None else 0
        ts=int(now.timestamp())-max(age,0)
        def add(status,info=info,kind=kind): events.append({"kind":kind,"text":game_alerts.summary(kind,info),"status":status,"info":info,"at":ts})
        if age<=CONSOLE_LIVE_AGE: at=None
        elif age<=game_alerts.HISTORY_MAX_AGE.total_seconds(): at=now-timedelta(seconds=age)
        else: ignored+=1; k["old"]+=1; add("old"); continue
        if not store: add("tray"); continue
        result=await store_event(db,kind,info,member.discord_id,at)
        if result.get("round_started"): events.append({"kind":"round","text":"Payout round started","status":"saved","info":{},"at":ts})
        if result.get("ignored"): ignored+=1; k["ignored"]+=1; add("ignored",{**info,"reason":result["reason"]} if result.get("reason") else info)
        elif result.get("duplicate"): dup+=1; k["dup"]+=1; add("dup")
        else: saved+=1; k["saved"]+=1; add("history" if at else "saved")
    await db.commit()
    return {"saved":saved,"dup":dup,"ignored":ignored,"rules_version":game_alerts.RULES_VERSION,"by_kind":by_kind,"events":events}

# Batches of console.log lines from the tray app.
@app.post("/api/member/console-ingest")
@limiter.limit("60/minute")
@limiter.limit("120/minute", key_func=get_remote_address)
async def console_ingest(request: Request, data: ConsoleIngest, member: Member=Depends(console_member), db: AsyncSession=Depends(get_session), _=Depends(console_body_limit)):
    member.last_ingest_at=datetime.now(timezone.utc)
    return await ingest_lines(db,member,data.sent_at,data.lines)

# The same batches from the browser picker. While the tray is live it stores them, so the browser only gets the events back.
# ponytail: if the tray dies without a heartbeat, picker lines go unstored for up to 90s.
@app.post("/api/member/log-ingest")
@limiter.limit("120/minute")
async def log_ingest(request: Request, data: ConsoleIngest, user: dict=Depends(member_user), db: AsyncSession=Depends(get_session), _=Depends(console_body_limit)):
    member=await db.get(Member,user["id"]); live=tray_live(member)
    return {**await ingest_lines(db,member,data.sent_at,data.lines,store=not live),"tray":live}

# Server staff press a keybind in game (`echo PO_SIT_TAKEN`) when they take a sit; their own console log reports it.
# Sits are personal: only the member sees and resets their own count.
@app.post("/api/member/sits")
@limiter.limit("30/minute")
async def report_sit(request: Request, user: dict=Depends(member_user), db: AsyncSession=Depends(get_session)):
    return await store_game_alert(db,"sit",{},user["id"])

@app.post("/api/member/sits/reset")
@limiter.limit("10/minute")
async def reset_my_sits(request: Request, user: dict=Depends(member_user), db: AsyncSession=Depends(get_session)):
    key=f"sit_reset:{user['id']}"; now=datetime.now(timezone.utc)
    row=await db.get(Setting,key)
    if row is None: db.add(Setting(key=key,value={"reset_at":now.isoformat()}))
    else: row.value={"reset_at":now.isoformat()}
    await db.commit(); return {"reset_at":now}

class SitAdjust(BaseModel):
    delta: Literal[1, -1]

@app.post("/api/member/sits/adjust")
@limiter.limit("60/minute")
async def adjust_my_sits(request: Request, data: SitAdjust, user: dict=Depends(member_user), db: AsyncSession=Depends(get_session)):
    """Fix the count by hand: +1 adds a sit now, -1 removes this week's latest one."""
    if data.delta==1:
        db.add(GameAlert(kind="sit",dedup_key=f"sit:{user['id']}:manual",details={"manual":True},reporter_id=user["id"],reporters=[user["id"]],created_at=datetime.now(timezone.utc)))
    else:
        sits_since,_=await counters_since(db,f"sit_reset:{user['id']}")
        latest=await db.scalar(select(GameAlert).where(GameAlert.kind=="sit",GameAlert.reporter_id==user["id"],GameAlert.created_at>=sits_since)
                               .order_by(GameAlert.created_at.desc(),GameAlert.id.desc()).limit(1))
        if latest: await db.delete(latest)
    await db.commit()
    return await my_game_stats(user,db)

@app.put("/api/member/game-name")
@limiter.limit("10/minute")
async def set_game_name(request: Request, data: GameName, user: dict=Depends(member_user), db: AsyncSession=Depends(get_session)):
    member=await db.get(Member,user["id"])
    member.game_name=game_alerts.clean_name(data.game_name or "") or None
    await db.commit(); return {"game_name":member.game_name}

@app.get("/api/member/game-names")
async def member_game_names(user: dict=Depends(member_user), db: AsyncSession=Depends(get_session)):
    """The gang's in-game names, so members' browsers only report kills that involve us."""
    return sorted(await gang_game_names(db))

async def counters_since(db: AsyncSession, key: str="game_counters") -> tuple[datetime, datetime | None]:
    row=await db.get(Setting,key)
    reset_at=datetime.fromisoformat(row.value["reset_at"]) if row and row.value.get("reset_at") else None
    return game_alerts.counter_start(datetime.now(timezone.utc),reset_at),reset_at

async def counter_rows(db: AsyncSession, since: datetime) -> list[GameAlert]:
    return (await db.scalars(select(GameAlert).where(GameAlert.created_at>=since,GameAlert.kind.in_(game_alerts.COUNTED)))).all()

@app.get("/api/member/game-stats")
async def my_game_stats(user: dict=Depends(member_user), db: AsyncSession=Depends(get_session)):
    """The member's own counters: sits since Monday or their own reset, alerts reported since the gang's weekly start."""
    sits_since,_=await counters_since(db,f"sit_reset:{user['id']}")
    since,_=await counters_since(db)
    sits=await db.scalar(select(func.count()).select_from(GameAlert).where(GameAlert.kind=="sit",GameAlert.reporter_id==user["id"],GameAlert.created_at>=sits_since))
    return {"sits":sits,"sits_since":sits_since,"since":since,"reports":sum(1 for r in await counter_rows(db,since) if user["id"] in r.reporters)}

@app.get("/api/game-alerts/counters")
async def game_counters(user: dict=Depends(require("members.read")), db: AsyncSession=Depends(get_session)):
    """Per-person alerts reported this week; resets every Monday or with the reset button."""
    since,reset_at=await counters_since(db)
    people:dict[int,dict]={}
    for row in await counter_rows(db,since):
        for i in row.reporters: people.setdefault(i,{k:0 for k in game_alerts.COUNTED})[row.kind]+=1
    members={m.discord_id:m for m in (await db.scalars(select(Member).where(Member.discord_id.in_(people)))).all()} if people else {}
    result=[{"discord_id":str(i),"name":members[i].display_name if i in members else "Unknown member","avatar_url":members[i].avatar_url if i in members else None,
             **c,"reports":sum(c[k] for k in game_alerts.COUNTED)} for i,c in people.items()]
    return {"since":since,"reset_at":reset_at,"next_reset":game_alerts.week_start(datetime.now(timezone.utc))+timedelta(days=7),
            "people":sorted(result,key=lambda p:-p["reports"])}

@app.post("/api/game-alerts/counters/reset")
async def reset_game_counters(user: dict=Depends(require("admin")), db: AsyncSession=Depends(get_session)):
    """Start the counters from zero now. The alerts themselves are kept."""
    now=datetime.now(timezone.utc)
    since,_=await counters_since(db)
    row=await db.get(Setting,"game_counters")
    if row is None: db.add(Setting(key="game_counters",value={"reset_at":now.isoformat()}))
    else: row.value={"reset_at":now.isoformat()}
    await add_audit(db,"game_counters_reset",user["id"],None,old={"since":since.isoformat()},new={"reset_at":now.isoformat()},reason="Weekly alert counters reset from the Command Center")
    await db.commit(); return {"reset_at":now}

@app.get("/api/member/game-alerts")
async def recent_game_alerts(user: dict=Depends(member_user), db: AsyncSession=Depends(get_session)):
    rows=(await db.scalars(select(GameAlert).where(GameAlert.kind.in_(list(game_alerts.CHANNEL_FIELDS)),GameAlert.created_at>=datetime.now(timezone.utc)-timedelta(hours=24)).order_by(GameAlert.id.desc()).limit(30))).all()
    ids={r for row in rows for r in row.reporters}
    names={m.discord_id:m.display_name for m in (await db.scalars(select(Member).where(Member.discord_id.in_(ids)))).all()} if ids else {}
    return [{"id":r.id,"kind":r.kind,"text":game_alerts.summary(r.kind,r.details),"at":r.created_at,"posted":r.posted_at is not None,"from_log":r.error==game_alerts.HISTORY_NOTE,
             "reporters":[names.get(i,"Unknown member") for i in r.reporters]} for r in rows]


# Payout rounds: tray collects withdrawals and payments, browser tracks total and tax
def _is_tray_active(member: Member) -> bool:
    """Check if tray was active in the last 5 minutes."""
    if not member.last_ingest_at: return False
    seen=member.last_ingest_at if member.last_ingest_at.tzinfo else member.last_ingest_at.replace(tzinfo=timezone.utc)  # sqlite drops tz
    return (datetime.now(timezone.utc) - seen).total_seconds() < 300

class PayoutAmountRequest(BaseModel):
    amount: int = Field(ge=1)
    tax_rate: int = Field(default=0, ge=0, le=100)
    share: bool = True

@app.post("/api/member/payout-round/open")
@limiter.limit("10/minute")
async def open_payout_round(request: Request, user: dict=Depends(member_user), db: AsyncSession=Depends(get_session)):
    """Create or reopen a payout round."""
    member_id=user["id"]
    row=await db.scalar(select(PayoutRound).where(PayoutRound.member_id==member_id,PayoutRound.closed_at.is_(None)))
    if row: return {"id":row.id,"tax_rate":row.tax_rate}
    row=PayoutRound(member_id=member_id,tax_rate=0)
    db.add(row); await db.commit(); return {"id":row.id,"tax_rate":row.tax_rate}

@app.post("/api/member/payout-round/set-amount")
@limiter.limit("30/minute")
async def set_copied_amount(request: Request, data: PayoutAmountRequest, user: dict=Depends(member_user), db: AsyncSession=Depends(get_session)):
    """Update the copied /give amount, with the round's tax and whether a match is shared to Discord. Opens a round if needed."""
    row,_=await open_round(db,user["id"])
    row.copied_amount=data.amount; row.tax_rate=data.tax_rate; row.share=data.share; await db.commit(); return {"copied_amount":row.copied_amount}

class PayoutMarkRequest(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    amount: int = Field(ge=0, le=2_000_000_000)
    kind: Literal["paid", "partial", "iou"]
    tax: int = Field(default=0, ge=0, le=100)
    ignored_ts: int | None = None  # ts of the queued unmatched payment this mark settles: it leaves the queue in the same transaction

def _payment_json(p: PayoutPayment) -> dict:
    return {"id":p.id,"ts":int(p.matched_at.timestamp()*1000),"name":p.payer_name,"amount":p.amount,"kind":p.kind,"tax":p.tax}

@app.post("/api/member/payout-round/mark")
@limiter.limit("60/minute")
async def mark_payout(request: Request, data: PayoutMarkRequest, user: dict=Depends(member_user), db: AsyncSession=Depends(get_session)):
    """Record a manual payment line (paid, partial or IOU). Each call appends a row; withdrawals are not settled.
    The Discord post is a GameAlert row keyed by the payment id, made in the same transaction, so it posts once."""
    row,_=await open_round(db,user["id"])
    now=datetime.now(timezone.utc); name=data.name.strip()
    pay=PayoutPayment(round_id=row.id,payer_name=name,amount=data.amount,matched_at=now,tax=data.tax,kind=data.kind); db.add(pay); await db.flush()
    if data.ignored_ts is not None:
        rest=[x for x in _ignored_list(row) if not (x.get("ts")==data.ignored_ts and x.get("name","").casefold()==name.casefold())]
        row.last_ignored_payment=json.dumps(rest) if rest else None
    if row.share:  # feed row (already "posted"): the round's single report message is edited by the bot instead
        await db.execute(update(PayoutRound).where(PayoutRound.id==row.id).values(report_dirty=True))
        db.add(GameAlert(kind="payout",dedup_key=f"payout:mark:{pay.id}",details={"name":name,"amount":data.amount,"tax":data.tax,"tip":False,"status":data.kind},
                         reporter_id=user["id"],reporters=[user["id"]],created_at=now,posted_at=now))
    await db.commit(); return _payment_json(pay)

@app.delete("/api/member/payout-round/mark/{payment_id}")
@limiter.limit("60/minute")
async def unmark_payout(request: Request, payment_id: int, user: dict=Depends(member_user), db: AsyncSession=Depends(get_session)):
    """Undo one payment row of the open round (manual or tray-matched). Does not re-post or un-settle withdrawals."""
    pay=await db.get(PayoutPayment,payment_id)
    rnd=await db.get(PayoutRound,pay.round_id) if pay else None
    if not rnd or rnd.member_id!=user["id"] or rnd.closed_at: raise HTTPException(404,"No such payment in your open round")
    await db.delete(pay)
    if rnd.share: await db.execute(update(PayoutRound).where(PayoutRound.id==rnd.id).values(report_dirty=True))
    await db.commit(); return {"deleted":payment_id}

@app.get("/api/member/payout-round")
@limiter.limit("30/minute")
async def get_payout_round(request: Request, user: dict=Depends(member_user), db: AsyncSession=Depends(get_session)):
    """Get the current open payout round with all withdrawals and payments."""
    member_id=user["id"]
    member=await db.get(Member,member_id)
    row=await db.scalar(select(PayoutRound).where(PayoutRound.member_id==member_id,PayoutRound.closed_at.is_(None)))
    if not row: return {"tray_active":_is_tray_active(member)}
    withdrawals=(await db.scalars(select(PayoutWithdrawal).where(PayoutWithdrawal.round_id==row.id,PayoutWithdrawal.settled_at.is_(None)).order_by(PayoutWithdrawal.withdrawn_at))).all()
    payments=(await db.scalars(select(PayoutPayment).where(PayoutPayment.round_id==row.id).order_by(PayoutPayment.matched_at))).all()
    return {
        "id":row.id,
        "tax_rate":row.tax_rate,
        "copied_amount":row.copied_amount,
        "re_read_requested_at":int(row.re_read_requested_at.timestamp()*1000) if row.re_read_requested_at else None,
        "last_ignored_payment":(_ignored_list(row) or [None])[-1],
        "ignored_payments":_ignored_list(row),
        "withdrawals":[{"ts":int(w.withdrawn_at.timestamp()*1000),"amount":w.amount,"src":w.source} for w in withdrawals],
        "payments":[_payment_json(p) for p in payments],
        "tray_active":_is_tray_active(member)
    }

@app.post("/api/member/payout-round/close")
@limiter.limit("10/minute")
async def close_payout_round(request: Request, user: dict=Depends(member_user), db: AsyncSession=Depends(get_session)):
    """Close the current payout round."""
    member_id=user["id"]
    row=await db.scalar(select(PayoutRound).where(PayoutRound.member_id==member_id,PayoutRound.closed_at.is_(None)))
    if not row: raise HTTPException(404,"No open payout round")
    row.closed_at=datetime.now(timezone.utc)
    if row.share: await db.execute(update(PayoutRound).where(PayoutRound.id==row.id).values(report_dirty=True))  # the bot's final edit appends ROUND CLOSED
    await db.commit()
    withdrawals=(await db.scalars(select(PayoutWithdrawal).where(PayoutWithdrawal.round_id==row.id,PayoutWithdrawal.settled_at.is_(None)).order_by(PayoutWithdrawal.withdrawn_at))).all()
    payments=(await db.scalars(select(PayoutPayment).where(PayoutPayment.round_id==row.id).order_by(PayoutPayment.matched_at))).all()
    return {
        "id":row.id,
        "tax_rate":row.tax_rate,
        "copied_amount":row.copied_amount,
        "closed_at":row.closed_at,
        "withdrawals":[{"ts":int(w.withdrawn_at.timestamp()*1000),"amount":w.amount,"src":w.source} for w in withdrawals],
        "payments":[_payment_json(p) for p in payments]
    }

@app.post("/api/member/payout-round/request-re-read")
@limiter.limit("10/minute")
async def request_re_read(request: Request, user: dict=Depends(member_user), db: AsyncSession=Depends(get_session)):
    """Request the tray to re-read the entire console.log."""
    row,_=await open_round(db,user["id"])
    row.re_read_requested_at=datetime.now(timezone.utc)
    await db.commit()
    return {"re_read_requested_at":int(row.re_read_requested_at.timestamp()*1000)}


@app.get("/api/game-alerts/overview")
async def game_alerts_overview(days: int=7, user: dict=Depends(require("members.read")), db: AsyncSession=Depends(get_session)):
    """Staff view: alert counts, who reports, who raids us, and how each raid went."""
    days=max(1,min(days,90))
    rows=(await db.scalars(select(GameAlert).where(GameAlert.kind!="sit",GameAlert.created_at>=datetime.now(timezone.utc)-timedelta(days=days)).order_by(GameAlert.id).limit(20000))).all()
    ids={r for row in rows for r in row.reporters}
    members={m.discord_id:m for m in (await db.scalars(select(Member).where(Member.discord_id.in_(ids)))).all()} if ids else {}
    def person(i:int) -> dict:
        m=members.get(i)
        return {"discord_id":str(i),"name":m.display_name if m else "Unknown member","avatar_url":m.avatar_url if m else None}
    totals={kind:0 for kind in game_alerts.KINDS if kind!="sit"}; reports:dict[int,int]={}; intruders:dict[str,dict]={}; territories:dict[str,int]={}; payout_total=0
    for row in rows:
        totals[row.kind]=totals.get(row.kind,0)+1
        if row.kind=="raid": continue  # the kill it came from is already counted
        for i in row.reporters: reports[i]=reports.get(i,0)+1
        if row.kind=="scanner":
            entry=intruders.setdefault(row.details["who"].casefold(),{"name":row.details["who"],"trips":0,"kills":0,"deaths":0}); entry["trips"]+=1
        elif row.kind=="territory": territories[row.details["name"]]=territories.get(row.details["name"],0)+1
        elif row.kind=="payout": payout_total+=0 if row.details.get("status")=="iou" else row.details.get("amount",0)
    gang=await gang_game_names(db)
    fights=game_alerts.fights([{"kind":r.kind,"details":r.details,"at":r.created_at,"reporters":r.reporters} for r in rows],gang)
    raids=[f for f in fights if f["type"]=="raid"]; turf_fights=[f for f in fights if f["type"]=="turf"]
    for raid in fights:
        for kill in raid["kills"]:
            kill["killer_ours"],kill["victim_ours"]=kill["killer"].casefold() in gang,kill["victim"].casefold() in gang
            if kill["side"]=="lost" and kill["killer"].casefold() in intruders: intruders[kill["killer"].casefold()]["kills"]+=1
            if kill["side"]=="won" and kill["victim"].casefold() in intruders: intruders[kill["victim"].casefold()]["deaths"]+=1
        raid["reporters"]=[person(i) for i in raid["reporters"]]
        raid["outcome_label"]=game_alerts.OUTCOMES[raid["outcome"]]
    return {"days":days,"totals":totals,"payout_total":payout_total,
            "outcomes":{key:sum(1 for r in raids if r["outcome"]==key) for key in game_alerts.OUTCOMES},
            "reporters":[{**person(i),"reports":n} for i,n in sorted(reports.items(),key=lambda x:-x[1])[:10]],
            "intruders":sorted(intruders.values(),key=lambda x:(-x["trips"],-x["kills"]))[:15],
            "territories":[{"name":k,"captures":v} for k,v in sorted(territories.items(),key=lambda x:-x[1])],
            "turf":{"fights":len(turf_fights),"wars":sum(1 for f in turf_fights if f.get("war")),"won":sum(f["won"] for f in turf_fights),"lost":sum(f["lost"] for f in turf_fights)},
            "raids":raids[:50],"turf_fights":turf_fights[:50]}


@app.get("/api/public/members")
async def public_members(q: str="", rank: int|None=None, db: AsyncSession=Depends(get_session)):
    query=select(Member).where(Member.left_at.is_(None))
    if q: query=query.where(Member.display_name.ilike(f"%{q[:100]}%"))
    rows=(await db.scalars(query.order_by(Member.display_name).limit(100))).all()
    return [{"discord_id":str(m.discord_id),"display_name":m.display_name,"avatar_url":m.avatar_url,"roles":[str(x) for x in (m.discord_roles or [])]} for m in rows]

@app.get("/api/members")
async def members(q: str="", status: str="", rank: int|None=None, role: int|None=None, loa: bool|None=None, blacklisted: bool|None=None, user:dict=Depends(require("members.read")), db:AsyncSession=Depends(get_session)):
    query=select(Member).where(Member.left_at.is_(None))
    if q: query=query.where((Member.display_name.ilike(f"%{q[:100]}%")) | (Member.username.ilike(f"%{q[:100]}%")))
    rows=(await db.scalars(query.order_by(Member.display_name).limit(250))).all()
    ranks=(await db.scalars(select(Rank).where(Rank.active.is_(True)))).all()
    loa_ids=set((await db.scalars(select(Loa.member_id).where(Loa.active.is_(True)))).all())
    blacklisted_steam=set((await db.scalars(select(Blacklist.steam_id64).where(Blacklist.active.is_(True)))).all())
    result=[]
    for m in rows:
        current=max((r for r in ranks if r.discord_role_id in (m.discord_roles or [])),key=lambda r:r.position,default=None)
        is_loa=m.discord_id in loa_ids; is_blacklisted=bool(m.steam_id64 and m.steam_id64 in blacklisted_steam)
        if rank and (not current or current.discord_role_id != rank): continue
        if role and role not in (m.discord_roles or []): continue
        if loa is not None and loa != is_loa: continue
        if blacklisted is not None and blacklisted != is_blacklisted: continue
        if status == "online" and not m.is_online: continue
        if status == "offline" and m.is_online: continue
        result.append({"discord_id":str(m.discord_id),"username":m.username,"display_name":m.display_name,"avatar_url":m.avatar_url,"roles":[str(x) for x in (m.discord_roles or [])],"joined_at":m.joined_at,"online":m.is_online,"status":m.status or ("online" if m.is_online else "offline"),"steam_id64":m.steam_id64,"rank":{"role_id":str(current.discord_role_id),"name":current.name,"position":current.position} if current else None,"loa":is_loa,"blacklisted":is_blacklisted})
    return result

@app.get("/api/members/{discord_id}")
async def member_profile(discord_id:int,user:dict=Depends(require("members.read")),db:AsyncSession=Depends(get_session)):
    m=await db.get(Member,discord_id)
    if not m: raise HTTPException(404,"Member not found")
    logs=(await db.scalars(select(AuditLog).where(AuditLog.target_id==discord_id).order_by(AuditLog.created_at.desc()).limit(100))).all()
    loas=(await db.scalars(select(Loa).where(Loa.member_id==discord_id).order_by(Loa.created_at.desc()))).all()
    steam_blacklists=[] if not m.steam_id64 else (await db.scalars(select(Blacklist).where(Blacklist.steam_id64==m.steam_id64).order_by(Blacklist.created_at.desc()))).all()
    ranks=(await db.scalars(select(Rank).where(Rank.discord_role_id.in_(m.discord_roles or []),Rank.active.is_(True)))).all()
    current=max(ranks,key=lambda r:r.position,default=None)
    temp=await db.scalar(select(TempPartyGrant).where(TempPartyGrant.member_id==discord_id,TempPartyGrant.active.is_(True)))
    role_rows=(await db.scalars(select(DiscordRole).where(DiscordRole.discord_role_id.in_(m.discord_roles or [])).order_by(DiscordRole.position.desc()))).all()
    # Role changes and temp party entries are shown as the Discord roles themselves (name + colour).
    def role_ids(v): return {int(r) for r in ((v or {}).get("roles") or [])+([(v or {}).get("role")] if (v or {}).get("role") else [])}
    temp_role=int(os.environ["TEMP_PARTY_ROLE_ID"]) if os.environ.get("TEMP_PARTY_ROLE_ID","").isdigit() else None
    wanted=set().union(*(role_ids(x.old_value)|role_ids(x.new_value) for x in logs),{temp_role} if temp_role else set())
    lookup={str(r.discord_role_id):{"name":r.name,"color":r.color} for r in (await db.scalars(select(DiscordRole).where(DiscordRole.discord_role_id.in_(wanted)))).all()} if wanted else {}
    def history_row(x):
        before,after=role_ids(x.old_value) if x.action=="role_change" else set(),role_ids(x.new_value) if x.action=="role_change" else set()
        return {"action":x.action,"reason":x.reason,"at":x.created_at,"old":x.old_value,"new":x.new_value,"actor_id":str(x.actor_id) if x.actor_id else None,"roles_added":[str(r) for r in sorted(after-before)],"roles_removed":[str(r) for r in sorted(before-after)],"role_id":str(temp_role) if temp_role and x.action.startswith("temp_party") else None}
    return {"member":{"discord_id":str(m.discord_id),"username":m.username,"display_name":m.display_name,"avatar_url":m.avatar_url,"roles":[{"id":str(r.discord_role_id),"name":r.name,"color":r.color} for r in role_rows],"joined_at":m.joined_at,"steam_id64":m.steam_id64,"game_name":m.game_name,"rank":{"name":current.name,"role_id":str(current.discord_role_id),"position":current.position} if current else None},"loas":[{"id":x.id,"reason":x.reason,"starts_at":x.starts_at,"ends_at":x.ends_at,"active":x.active} for x in loas],"temp_party":{"id":temp.id,"expires_at":temp.expires_at,"active":temp.active,"granted_by":str(temp.granted_by)} if temp else None,"blacklists":[{"id":x.public_id,"reason":x.reason,"active":x.active,"steam":x.steam_snapshot,"at":x.created_at} for x in steam_blacklists],"history":[history_row(x) for x in logs],"role_lookup":lookup,"temp_party_max_hours":await temp_party_max(db)}

@app.post("/api/temp-party/grant",status_code=202)
@limiter.limit("12/minute")
async def temp_party_grant(request:Request,data:TempPartyGrantRequest,user:dict=Depends(require("members.rank")),db:AsyncSession=Depends(get_session)):
    m=await db.get(Member,data.member_id)
    if not m or m.left_at is not None: raise HTTPException(404,"Member not found")
    mx=await temp_party_max(db)
    if data.hours>mx: raise HTTPException(422,f"Max {mx} hours")
    if m.steam_id64:
        blacklist_row=await db.scalar(select(Blacklist).where(Blacklist.steam_id64==m.steam_id64,Blacklist.active.is_(True)))
        if blacklist_row: raise HTTPException(409,"This member is blacklisted and cannot receive temporary access")
    if (await db.scalars(select(Rank).where(Rank.discord_role_id.in_(m.discord_roles or []),Rank.active.is_(True)))).first(): raise HTTPException(409,"Member is already a gang member")
    if await db.scalar(select(TempPartyGrant.id).where(TempPartyGrant.member_id==data.member_id,TempPartyGrant.active.is_(True))): raise HTTPException(409,"Member already has an active temp party grant")
    if await db.scalar(select(ManagedAction.id).where(ManagedAction.action=="temp_party_grant",ManagedAction.target_id==data.member_id,ManagedAction.status.in_([ActionStatus.pending,ActionStatus.processing]))): raise HTTPException(409,"A temp party grant is already queued for this member")
    expires_at=datetime.now(timezone.utc)+timedelta(hours=data.hours)
    action=ManagedAction(action="temp_party_grant",actor_id=user["id"],target_id=data.member_id,payload={"reason":data.reason,"expires_at":expires_at.isoformat()})
    db.add(action); await db.commit()
    return {"accepted":True,"action_id":action.id}

@app.post("/api/temp-party/revoke",status_code=202)
@limiter.limit("8/minute")
async def temp_party_revoke(request:Request,data:TempPartyRevoke,user:dict=Depends(require("members.rank")),db:AsyncSession=Depends(get_session)):
    grant=await db.scalar(select(TempPartyGrant).where(TempPartyGrant.member_id==data.member_id,TempPartyGrant.active.is_(True)))
    if not grant: raise HTTPException(404,"No active temp party grant")
    action=ManagedAction(action="temp_party_revoke",actor_id=user["id"],target_id=data.member_id,payload={"grant_id":grant.id,"reason":data.reason})
    db.add(action); await db.commit()
    return {"accepted":True,"action_id":action.id}

async def rank_action(action:str,target_id:int,data:RankAction,user:dict,db:AsyncSession):
    if target_id==user["id"]: raise HTTPException(400,"You cannot change your own rank")
    desired=(await db.scalar(select(Rank).where(Rank.discord_role_id==data.new_rank_role_id,Rank.active.is_(True))))
    target=await db.get(Member,target_id)
    if not desired or not target: raise HTTPException(404,"Rank or member not found")
    current=(await db.scalars(select(Rank).where(Rank.discord_role_id.in_(target.discord_roles or []),Rank.active.is_(True)))).all()
    current_rank=max(current,key=lambda r:r.position,default=None)
    if desired.position >= user["rank_position"] or (current_rank and current_rank.position >= user["rank_position"]): raise HTTPException(403,"Hierarchy prevents this action")
    if action=="promote" and current_rank and desired.position<=current_rank.position: raise HTTPException(400,"Selected rank is not a promotion")
    if action=="demote" and (not current_rank or desired.position>=current_rank.position): raise HTTPException(400,"Selected rank is not a demotion")
    db.add(ManagedAction(action=action,actor_id=user["id"],target_id=target_id,payload={"new_rank_role_id":data.new_rank_role_id,"reason":data.reason}))
    await db.commit(); return {"accepted":True,"message":"Queued for live Discord validation and execution."}

@app.post("/api/members/{discord_id}/promote",status_code=202)
@limiter.limit("12/minute")
async def promote(request:Request,discord_id:int,data:RankAction,user:dict=Depends(require("members.rank")),db:AsyncSession=Depends(get_session)): return await rank_action("promote",discord_id,data,user,db)
@app.post("/api/members/{discord_id}/demote",status_code=202)
@limiter.limit("12/minute")
async def demote(request:Request,discord_id:int,data:RankAction,user:dict=Depends(require("members.rank")),db:AsyncSession=Depends(get_session)): return await rank_action("demote",discord_id,data,user,db)

@app.post("/api/blacklists",status_code=202)
@limiter.limit("8/minute")
async def blacklist(request:Request,data:BlacklistRequest,user:dict=Depends(require("blacklist.manage")),db:AsyncSession=Depends(get_session)):
    db.add(ManagedAction(action="blacklist",actor_id=user["id"],target_id=None,payload=data.model_dump()))
    await db.commit(); return {"accepted":True}

@app.post("/api/blacklists/sync",status_code=202)
@limiter.limit("4/minute")
async def sync_blacklists(request:Request,user:dict=Depends(require("blacklist.manage")),db:AsyncSession=Depends(get_session)):
    """Ask the bot to re-read the Discord blacklist channel and import what is there."""
    row=ManagedAction(action="blacklist_sync",actor_id=user["id"],target_id=None,payload={})
    db.add(row); await db.commit(); await db.refresh(row); return {"action_id":row.id}

@app.get("/api/actions/{action_id}")
async def action_status(action_id:int,user:dict=Depends(current_user),db:AsyncSession=Depends(get_session)):
    row=await db.get(ManagedAction,action_id)
    if not row or row.actor_id!=user["id"]: raise HTTPException(404,"Action not found")
    return {"id":row.id,"action":row.action,"status":row.status.value,"error":row.error,"result":(row.payload or {}).get("result")}

@app.put("/api/blacklists/{public_id}",status_code=202)
@limiter.limit("12/minute")
async def edit_blacklist(request:Request,public_id:str,data:ReasonUpdate,user:dict=Depends(require("blacklist.manage")),db:AsyncSession=Depends(get_session)):
    row=await db.scalar(select(Blacklist).where(Blacklist.public_id==public_id))
    if not row: raise HTTPException(404,"Blacklist entry not found")
    if not row.active: raise HTTPException(409,"Removed blacklist entries cannot be edited")
    action=ManagedAction(action="blacklist_edit",actor_id=user["id"],target_id=row.id,payload={"reason":data.reason})
    db.add(action); await db.flush(); action_id=action.id; await db.commit()
    return {"accepted":True,"action_id":action_id,"message":"Reason update queued; the bot will edit the Discord blacklist embed."}

@app.delete("/api/blacklists/{public_id}",status_code=202)
@limiter.limit("8/minute")
async def remove_blacklist(request:Request,public_id:str,user:dict=Depends(require("blacklist.manage")),db:AsyncSession=Depends(get_session)):
    row=await db.scalar(select(Blacklist).where(Blacklist.public_id==public_id))
    if not row: raise HTTPException(404,"Blacklist entry not found")
    if not row.active: raise HTTPException(409,"Blacklist entry is already removed")
    action=ManagedAction(action="blacklist_remove",actor_id=user["id"],target_id=row.id,payload={"reason":"Removed by authorized Phoenix Order staff"})
    db.add(action); await db.flush(); action_id=action.id; await db.commit()
    return {"accepted":True,"action_id":action_id,"message":"Removal queued; the original Discord embed will be marked removed."}

@app.post("/api/loas",status_code=202)
@limiter.limit("8/minute")
async def create_loa(request:Request,data:LoaCreate,user:dict=Depends(require("loa.manage")),db:AsyncSession=Depends(get_session)):
    if data.starts_at.tzinfo is None or data.ends_at.tzinfo is None or data.ends_at<=data.starts_at: raise HTTPException(422,"LOA dates must include a timezone and end after the start")
    member=await db.get(Member,data.member_id)
    if not member or member.left_at is not None: raise HTTPException(404,"Active Discord member not found")
    existing=await db.scalar(select(Loa.id).where(Loa.member_id==data.member_id,Loa.active.is_(True)))
    if existing: raise HTTPException(409,"This member already has an active LOA")
    action=ManagedAction(action="loa_create",actor_id=user["id"],target_id=data.member_id,payload={"reason":data.reason,"starts_at":data.starts_at.isoformat(),"ends_at":data.ends_at.isoformat()})
    db.add(action); await db.flush(); action_id=action.id; await db.commit()
    return {"accepted":True,"action_id":action_id}

@app.put("/api/loas/{loa_id}",status_code=202)
@limiter.limit("12/minute")
async def edit_loa(request:Request,loa_id:int,data:LoaUpdate,user:dict=Depends(require("loa.manage")),db:AsyncSession=Depends(get_session)):
    row=await db.get(Loa,loa_id)
    if not row: raise HTTPException(404,"LOA record not found")
    if not row.active: raise HTTPException(409,"Inactive LOA records cannot be edited")
    if data.starts_at.tzinfo is None or data.ends_at.tzinfo is None or data.ends_at<=data.starts_at: raise HTTPException(422,"LOA dates must include a timezone and end after the start")
    action=ManagedAction(action="loa_edit",actor_id=user["id"],target_id=row.member_id,payload={"loa_id":loa_id,"reason":data.reason,"starts_at":data.starts_at.isoformat(),"ends_at":data.ends_at.isoformat()})
    db.add(action); await db.flush(); action_id=action.id; await db.commit()
    return {"accepted":True,"action_id":action_id}

@app.delete("/api/loas/{loa_id}",status_code=202)
@limiter.limit("8/minute")
async def remove_loa(request:Request,loa_id:int,user:dict=Depends(require("loa.manage")),db:AsyncSession=Depends(get_session)):
    row=await db.get(Loa,loa_id)
    if not row: raise HTTPException(404,"LOA record not found")
    if not row.active: raise HTTPException(409,"LOA is already inactive")
    action=ManagedAction(action="loa_remove",actor_id=user["id"],target_id=row.member_id,payload={"loa_id":loa_id,"reason":"Ended by authorized Phoenix Order staff"})
    db.add(action); await db.flush(); action_id=action.id; await db.commit()
    return {"accepted":True,"action_id":action_id}

@app.put("/api/base-info",status_code=202)
@limiter.limit("10/minute")
async def update_base_info(request:Request,data:BaseInfoUpdate,user:dict=Depends(require("admin")),db:AsyncSession=Depends(get_session)):
    changes=data.model_dump(exclude={"reason"},exclude_none=True)
    if not changes: raise HTTPException(422,"Provide at least one base information field to update")
    action=ManagedAction(action="base_update",actor_id=user["id"],target_id=None,payload={**changes,"reason":data.reason})
    db.add(action); await db.flush(); action_id=action.id; await db.commit()
    return {"accepted":True,"action_id":action_id,"message":"Base embed update queued for the bot."}

@app.get("/api/dashboard")
async def dashboard(user:dict=Depends(current_user),db:AsyncSession=Depends(get_session)):
    recent=(await db.scalars(select(AuditLog).order_by(AuditLog.created_at.desc()).limit(10))).all()
    return {"members":await db.scalar(select(func.count()).select_from(Member).where(Member.left_at.is_(None))),"online_members":await db.scalar(select(func.count()).select_from(Member).where(Member.left_at.is_(None),Member.is_online.is_(True))),"active_loas":await db.scalar(select(func.count()).select_from(Loa).where(Loa.active.is_(True))),"active_blacklists":await db.scalar(select(func.count()).select_from(Blacklist).where(Blacklist.active.is_(True))),"recent_promotions":await db.scalar(select(func.count()).select_from(AuditLog).where(AuditLog.action=="promote")),"recent_demotions":await db.scalar(select(func.count()).select_from(AuditLog).where(AuditLog.action=="demote")),"pending_actions":await db.scalar(select(func.count()).select_from(ManagedAction).where(ManagedAction.status=="pending")),"activity":[{"action":x.action,"actor_id":x.actor_id,"target_id":x.target_id,"reason":x.reason,"at":x.created_at} for x in recent]}

@app.get("/api/ranks")
async def ranks(user:dict=Depends(current_user),db:AsyncSession=Depends(get_session)):
    rows=(await db.scalars(select(Rank).order_by(Rank.position.desc()))).all()
    return [{"role_id":str(r.discord_role_id),"name":r.name,"position":r.position,"staff_access":r.staff_access,"permissions":r.permissions,"active":r.active,"auto":r.auto} for r in rows]

@app.get("/api/discord-roles")
async def discord_roles(user:dict=Depends(require("admin")),db:AsyncSession=Depends(get_session)):
    rows=(await db.scalars(select(DiscordRole).order_by(DiscordRole.position.desc()))).all()
    rank_ids=set((await db.scalars(select(Rank.discord_role_id).where(Rank.active.is_(True)))).all())
    return [{"role_id":str(r.discord_role_id),"name":r.name,"position":r.position,"color":r.color,"managed":r.managed,"is_rank":r.discord_role_id in rank_ids,"suggested":", ".join(sorted(granted_by_discord([r.permissions or 0])))} for r in rows]

@app.get("/api/base-info")
async def base_info(user:dict=Depends(current_user),db:AsyncSession=Depends(get_session)):
    setting=await db.get(Setting,"base_info")
    events=(await db.scalars(select(AuditLog).where(AuditLog.action.in_(["base_command","base_updated"])).order_by(AuditLog.created_at.desc()).limit(100))).all()
    actor_ids={x.actor_id for x in events if x.actor_id}
    actors={}
    if actor_ids:
        people=(await db.scalars(select(Member).where(Member.discord_id.in_(actor_ids)))).all()
        actors={p.discord_id:{"username":p.username,"display_name":p.display_name,"avatar_url":p.avatar_url} for p in people}
    return {"info":setting.value if setting else None,"events":[{"id":e.id,"command":(e.new_value or {}).get("diagnostics",{}).get("command"),"operation":(e.new_value or {}).get("diagnostics",{}).get("operation"),"actor_id":str(e.actor_id) if e.actor_id else None,"actor":actors.get(e.actor_id),"old":e.old_value,"new":(e.new_value or {}).get("info"),"diagnostics":(e.new_value or {}).get("diagnostics",{}),"reason":e.reason,"at":e.created_at} for e in events]}

@app.put("/api/ranks/{role_id}")
async def upsert_rank(role_id:int,data:RankPayload,user:dict=Depends(require("admin")),db:AsyncSession=Depends(get_session)):
    if role_id != data.discord_role_id: raise HTTPException(400,"Role ID does not match request path")
    rank=await db.scalar(select(Rank).where(Rank.discord_role_id==role_id))
    duplicate=await db.scalar(select(Rank).where(Rank.position==data.position,Rank.discord_role_id!=role_id))
    if duplicate: raise HTTPException(409,"Rank position is already in use")
    if not rank: rank=Rank(**data.model_dump()); db.add(rank)
    else:
        for key,value in data.model_dump().items(): setattr(rank,key,value)
    audit=await add_audit(db,"rank_configured",user["id"],new=data.model_dump(),reason="Rank and staff permissions configured")
    await db.commit(); return {"ok":True,"audit_id":audit.reference}

@app.get("/api/audit-logs")
async def audit_logs(limit:int=100,user:dict=Depends(require("audit.read")),db:AsyncSession=Depends(get_session)):
    rows=(await db.scalars(select(AuditLog).order_by(AuditLog.created_at.desc()).limit(min(max(limit,1),250)))).all()
    user_ids=set()
    for r in rows:
        if r.actor_id: user_ids.add(r.actor_id)
        if r.target_id: user_ids.add(r.target_id)
    members_map={}
    if user_ids:
        people=(await db.scalars(select(Member).where(Member.discord_id.in_(user_ids)))).all()
        members_map={p.discord_id:{"username":p.username,"display_name":p.display_name,"avatar_url":p.avatar_url} for p in people}
    return [{"id":r.reference,"action":r.action,"actor_id":str(r.actor_id) if r.actor_id else None,"actor":members_map.get(r.actor_id),"target_id":str(r.target_id) if r.target_id else None,"target":members_map.get(r.target_id),"old":r.old_value,"new":r.new_value,"reason":r.reason,"at":r.created_at,"discord_status":r.discord_status,"discord_error":r.discord_error} for r in rows]

@app.get("/api/blacklists")
async def blacklists(q:str="",user:dict=Depends(require("blacklist.manage")),db:AsyncSession=Depends(get_session)):
    query=select(Blacklist).order_by(Blacklist.created_at.desc())
    if q: query=query.where(Blacklist.steam_id64.ilike(f"%{q[:100]}%"))
    rows=(await db.scalars(query.limit(250))).all()
    # Members who linked their Steam account in the member panel show up next to their blacklist entries.
    linked={m.steam_id64:m for m in (await db.scalars(select(Member).where(Member.steam_id64.in_({r.steam_id64 for r in rows})))).all()} if rows else {}
    member=lambda m:{"discord_id":str(m.discord_id),"display_name":m.display_name,"username":m.username,"avatar_url":m.avatar_url,"in_server":m.left_at is None} if m else None
    return [{"id":r.public_id,"steam_id64":r.steam_id64,"in_game_name":r.in_game_name,"reason":r.reason,"active":r.active,"steam":r.steam_snapshot,"created_at":r.created_at,"created_by":str(r.created_by),"linked_member":member(linked.get(r.steam_id64))} for r in rows]

@app.get("/api/loas")
async def loas(user:dict=Depends(require("loa.read")),db:AsyncSession=Depends(get_session)):
    rows=(await db.scalars(select(Loa).order_by(Loa.ends_at.desc()).limit(250))).all()
    people=(await db.scalars(select(Member).where(Member.discord_id.in_({r.member_id for r in rows})))).all() if rows else []
    names={m.discord_id:{"display_name":m.display_name,"username":m.username,"avatar_url":m.avatar_url,"steam_id64":m.steam_id64} for m in people}
    return [{"id":r.id,"reference":f"PO-LOA-{r.id:06d}","member_id":str(r.member_id),"member":names.get(r.member_id),"reason":r.reason,"starts_at":r.starts_at,"ends_at":r.ends_at,"active":r.active} for r in rows]

@app.get("/api/announcements")
async def announcements(db:AsyncSession=Depends(get_session)):
    # Public: meeting notes (rank changes, kicks and reasons) stay in the member panel.
    rows=(await db.scalars(select(Announcement).where(Announcement.published.is_(True),Announcement.kind!="meeting").order_by(Announcement.published_at.desc()))).all()
    return [{"id":r.id,"title":r.title,"body":r.body,"published_at":r.published_at} for r in rows]

async def apply_meeting_ranks(details:dict|None,title:str,user:dict,db:AsyncSession) -> dict:
    """Queue the promotions/demotions listed in published meeting notes.

    Uses the same bot action as Elevate/Demote (old rank roles removed, new one added,
    live Discord hierarchy re-checked). Members who already hold the rank, or already
    have that change queued, are skipped, so re-saving never repeats a change.
    """
    queued,already,failed=0,0,[]
    pending=(await db.scalars(select(ManagedAction).where(ManagedAction.action.in_(["promote","demote"]),ManagedAction.status.in_([ActionStatus.pending,ActionStatus.processing])))).all()
    queued_keys={(a.target_id,int(a.payload.get("new_rank_role_id",0))) for a in pending}
    for key,action in (("promotions","promote"),("demotions","demote")):
        for row in (details or {}).get(key,[]) or []:
            member_id,role_id=str(row.get("member_id") or ""),str(row.get("to_id") or "")
            if not (member_id.isdigit() and role_id.isdigit()):
                continue  # typed-in names or ranks: listed in the notes only
            label=row.get("member") or member_id
            target=await db.get(Member,int(member_id))
            rank=await db.scalar(select(Rank).where(Rank.discord_role_id==int(role_id),Rank.active.is_(True)))
            if not target or target.left_at: failed.append(f"{label}: not in the Discord"); continue
            if not rank: failed.append(f"{label}: {row.get('to') or role_id} is not an active rank"); continue
            if int(role_id) in (target.discord_roles or []) or (target.discord_id,int(role_id)) in queued_keys: already+=1; continue
            if target.discord_id==user["id"]: failed.append(f"{label}: you cannot change your own rank"); continue
            held=(await db.scalars(select(Rank).where(Rank.discord_role_id.in_(target.discord_roles or []),Rank.active.is_(True)))).all()
            current=max(held,key=lambda r:r.position,default=None)
            if rank.position>=user["rank_position"] or (current and current.position>=user["rank_position"]): failed.append(f"{label}: above your rank"); continue
            db.add(ManagedAction(action=action,actor_id=user["id"],target_id=target.discord_id,payload={"new_rank_role_id":int(role_id),"reason":f"Meeting notes: {title}"[:1000]}))
            queued_keys.add((target.discord_id,int(role_id))); queued+=1
    return {"queued":queued,"already":already,"failed":failed}

async def announcement_targets(db:AsyncSession) -> list[dict]:
    """Announcement channels from Settings → Discord channels (bot defaults + website overrides)."""
    overrides,defaults=await setting_value(db,"channel_overrides"),await setting_value(db,"channel_defaults")
    names={c["id"]:c["name"] for c in (await setting_value(db,"guild_text_channels")).get("channels",[])}
    labels={item["key"]:item["label"] for item in CHANNEL_SETTINGS}
    targets=[]
    for key in ANNOUNCEMENT_KEYS:
        channel=overrides.get(key) or defaults.get(key)
        targets.append({"key":key,"label":labels[key],"channel_id":str(channel) if channel else None,"channel_name":names.get(str(channel)) if channel else None})
    return targets

def mentions_value(mentions: "AnnouncementMentions | None") -> dict | None:
    """Stored form of the mentions; None when nobody is pinged."""
    if not mentions: return None
    value={"everyone":mentions.everyone,"here":mentions.here,"roles":list(dict.fromkeys(mentions.roles)),"users":list(dict.fromkeys(mentions.users))}
    return value if any(value.values()) else None

async def queue_announcement_post(row:Announcement,channel_key:str,ping:bool,user:dict,db:AsyncSession) -> dict:
    """Ask the bot to post (or update) the announcement in the chosen channel."""
    target=next((t for t in await announcement_targets(db) if t["key"]==channel_key),None)
    if not target: return {"ok":False,"error":"Unknown announcement channel."}
    if not target["channel_id"]: return {"ok":False,"channel":target["label"],"error":"No Discord channel is set for it yet (Settings → Discord channels)."}
    action=ManagedAction(action="announcement_post",actor_id=user["id"],target_id=None,payload={"announcement_id":row.id,"channel_key":channel_key,"ping":ping})
    db.add(action); await db.commit(); await db.refresh(action)
    return {"ok":True,"queued":True,"action_id":action.id,"channel":target["label"],"channel_name":target["channel_name"]}

@app.get("/api/announcement-channels")
async def announcement_channels(user:dict=Depends(require("admin")),db:AsyncSession=Depends(get_session)):
    return await announcement_targets(db)

@app.post("/api/announcements")
async def create_announcement(data:AnnouncementPayload,user:dict=Depends(require("admin")),db:AsyncSession=Depends(get_session)):
    row=Announcement(title=data.title,body=data.body,published=data.published,kind=data.kind,details=data.details,mentions=mentions_value(data.mentions),author_id=user["id"],published_at=datetime.now(timezone.utc) if data.published else None)
    ranks=await apply_meeting_ranks(data.details,data.title,user,db) if data.kind=="meeting" and data.published else None
    db.add(row); audit=await add_audit(db,"announcement_created",user["id"],new={"title":data.title,"published":data.published},reason="Announcement created"); await db.commit(); await db.refresh(row)
    discord=await queue_announcement_post(row,data.post_to,data.ping,user,db) if data.published and data.post_to else None
    return {"id":row.id,"audit_id":audit.reference,"rank_changes":ranks,"discord":discord}

@app.patch("/api/announcements/{announcement_id}")
async def update_announcement(announcement_id:int,data:AnnouncementPayload,user:dict=Depends(require("admin")),db:AsyncSession=Depends(get_session)):
    row=await db.get(Announcement,announcement_id)
    if not row: raise HTTPException(404,"Announcement not found")
    row.title,row.body,row.published,row.kind,row.details=data.title,data.body,data.published,data.kind,data.details
    row.mentions=mentions_value(data.mentions)
    if data.published and not row.published_at: row.published_at=datetime.now(timezone.utc)
    ranks=await apply_meeting_ranks(data.details,data.title,user,db) if data.kind=="meeting" and data.published else None
    audit=await add_audit(db,"announcement_updated",user["id"],new={"id":row.id,"published":row.published},reason="Announcement edited"); await db.commit()
    discord=await queue_announcement_post(row,data.post_to,data.ping,user,db) if data.published and data.post_to else None
    return {"ok":True,"audit_id":audit.reference,"rank_changes":ranks,"discord":discord}

@app.get("/api/admin/announcements")
async def admin_announcements(user:dict=Depends(require("admin")),db:AsyncSession=Depends(get_session)):
    rows=(await db.scalars(select(Announcement).order_by(Announcement.id.desc()))).all()
    labels={item["key"]:item["label"] for item in CHANNEL_SETTINGS}
    # discord_posts: {channel_key: {"channel_id", "message_ids"}}; older webhook-era entries are lists and are skipped.
    posted=lambda r:[{"id":k,"name":labels.get(k,k)} for k,v in (r.discord_posts or {}).items() if isinstance(v,dict)]
    return [{"id":r.id,"title":r.title,"body":r.body,"published":r.published,"published_at":r.published_at,"kind":r.kind,"details":r.details,"mentions":r.mentions,"posted_to":posted(r)} for r in rows]

@app.delete("/api/announcements/{announcement_id}",status_code=200)
async def delete_announcement(announcement_id:int,user:dict=Depends(require("admin")),db:AsyncSession=Depends(get_session)):
    row=await db.get(Announcement,announcement_id)
    if not row: raise HTTPException(404,"Announcement not found")
    old={"id":row.id,"title":row.title,"published":row.published}; await db.delete(row); audit=await add_audit(db,"announcement_deleted",user["id"],old=old,reason="Announcement deleted"); await db.commit(); return {"audit_id":audit.reference}


def wheel_payload(row: Wheel) -> dict:
    image_url=f"/api/wheels/{row.id}/image?v={row.image_version}" if row.image_version else None
    return {"id":row.id,"title":row.title,"names":row.names,"winners":row.winners or [],"prize":row.prize,"image_url":image_url,"source":row.source,"created_by":str(row.created_by) if row.created_by else None,"created_at":row.created_at}

WHEEL_IMAGE_MAX_BYTES=5*1024*1024
# Recognised by their first bytes, never by the client's filename or Content-Type (no SVG: it can carry scripts).
IMAGE_SIGNATURES=[(bytes.fromhex("89504e470d0a1a0a"),"image/png"),(bytes.fromhex("ffd8ff"),"image/jpeg"),(b"GIF87a","image/gif"),(b"GIF89a","image/gif")]

def image_type(data: bytes) -> str | None:
    if data[:4]==b"RIFF" and data[8:12]==b"WEBP": return "image/webp"
    return next((kind for signature,kind in IMAGE_SIGNATURES if data.startswith(signature)),None)

def clean_prize(value: str | None) -> str | None:
    return (value or "").strip() or None

@app.get("/api/voice-channels")
async def voice_channels(user:dict=Depends(current_user),db:AsyncSession=Depends(get_session)):
    """Voice channel occupancy mirrored by the bot (the website has no Discord connection)."""
    setting=await db.get(Setting,"voice_channels")
    return setting.value if setting else {"channels":[],"updated_at":None}

@app.get("/api/wheels")
async def wheels(user:dict=Depends(current_user),db:AsyncSession=Depends(get_session)):
    rows=(await db.scalars(select(Wheel).order_by(Wheel.created_at.desc()).limit(25))).all()
    return [{**wheel_payload(r),"names":None,"count":len(r.names or [])} for r in rows]

@app.get("/api/wheels/{wheel_id}")
async def wheel(wheel_id:str,db:AsyncSession=Depends(get_session)):
    """Public on purpose: anyone clicking a /spin link in Discord can open the wheel."""
    row=await db.get(Wheel,wheel_id)
    if not row: raise HTTPException(404,"Wheel not found")
    return wheel_payload(row)

@app.post("/api/wheels",status_code=201)
@limiter.limit("20/minute")
async def create_wheel(request:Request,data:WheelPayload,user:dict=Depends(current_user),db:AsyncSession=Depends(get_session)):
    now=datetime.now(timezone.utc).isoformat()
    row=Wheel(id=secrets.token_urlsafe(6),title=data.title,names=data.names,winners=[{"name":n,"at":now} for n in data.winners],prize=clean_prize(data.prize),source="website",created_by=user["id"])
    db.add(row); await db.commit(); await db.refresh(row); return wheel_payload(row)


@app.patch("/api/wheels/{wheel_id}")
@limiter.limit("30/minute")
async def update_wheel(request:Request,wheel_id:str,data:WheelUpdate,user:dict=Depends(current_user),db:AsyncSession=Depends(get_session)):
    """Set what the giveaway is for (works for /spin wheels from Discord too)."""
    row=await db.get(Wheel,wheel_id)
    if not row: raise HTTPException(404,"Wheel not found")
    fields=data.model_fields_set
    if "title" in fields and data.title: row.title=data.title
    if "prize" in fields: row.prize=clean_prize(data.prize)
    await db.commit(); await db.refresh(row); return wheel_payload(row)

@app.put("/api/wheels/{wheel_id}/image")
@limiter.limit("20/minute")
async def upload_wheel_image(request:Request,wheel_id:str,file:UploadFile=File(...),user:dict=Depends(current_user),db:AsyncSession=Depends(get_session)):
    """Attach a screenshot of the prize (PNG, JPEG, WebP or GIF, up to 5 MB)."""
    row=await db.get(Wheel,wheel_id)
    if not row: raise HTTPException(404,"Wheel not found")
    data=await file.read(WHEEL_IMAGE_MAX_BYTES+1)
    if len(data)>WHEEL_IMAGE_MAX_BYTES: raise HTTPException(413,"The screenshot must be 5 MB or smaller")
    kind=image_type(data)
    if not kind: raise HTTPException(415,"Upload a PNG, JPEG, WebP or GIF image")
    row.image,row.image_type,row.image_version=data,kind,secrets.token_hex(4)
    await db.commit(); await db.refresh(row); return wheel_payload(row)

@app.delete("/api/wheels/{wheel_id}/image")
async def delete_wheel_image(wheel_id:str,user:dict=Depends(current_user),db:AsyncSession=Depends(get_session)):
    row=await db.get(Wheel,wheel_id)
    if not row: raise HTTPException(404,"Wheel not found")
    row.image,row.image_type,row.image_version=None,None,None
    await db.commit(); await db.refresh(row); return wheel_payload(row)

@app.get("/api/wheels/{wheel_id}/image")
async def wheel_image(wheel_id:str,db:AsyncSession=Depends(get_session)):
    """Public like the wheel itself. The URL carries the version, so browsers may cache it for good."""
    row=await db.scalar(select(Wheel).where(Wheel.id==wheel_id).options(undefer(Wheel.image)))
    if not row or not row.image: raise HTTPException(404,"No screenshot for this wheel")
    return Response(row.image,media_type=row.image_type,headers={"Cache-Control":"public, max-age=31536000, immutable","X-Content-Type-Options":"nosniff","Content-Security-Policy":"default-src 'none'"})

@app.post("/api/wheels/{wheel_id}/winners")
@limiter.limit("30/minute")
async def add_wheel_winner(request:Request,wheel_id:str,data:WinnerPayload,user:dict=Depends(current_user),db:AsyncSession=Depends(get_session)):
    row=await db.get(Wheel,wheel_id)
    if not row: raise HTTPException(404,"Wheel not found")
    row.winners=[*(row.winners or []),{"name":data.name,"at":datetime.now(timezone.utc).isoformat()}]
    await db.commit(); return wheel_payload(row)

def week_start() -> datetime:
    today=datetime.now(timezone.utc).replace(hour=0,minute=0,second=0,microsecond=0)
    return today-timedelta(days=today.weekday())

@app.get("/api/meeting-notes/prefill")
async def meeting_prefill(since:datetime|None=None,user:dict=Depends(require("admin")),db:AsyncSession=Depends(get_session)):
    """What happened since `since` (default: Monday of this week), to pre-fill a meeting notes template."""
    since=since or week_start()
    if since.tzinfo is None: since=since.replace(tzinfo=timezone.utc)
    ranks={r.discord_role_id:r for r in (await db.scalars(select(Rank))).all()}
    def top_rank(role_ids):
        held=[ranks[int(x)] for x in (role_ids or []) if int(x) in ranks and ranks[int(x)].active]
        return max(held,key=lambda r:r.position,default=None)
    logs=(await db.scalars(select(AuditLog).where(AuditLog.created_at>=since,AuditLog.action.in_(["role_change","member_kicked"])).order_by(AuditLog.created_at))).all()
    ids={x.target_id for x in logs if x.target_id}|{x.actor_id for x in logs if x.actor_id}
    names={m.discord_id:m.display_name for m in (await db.scalars(select(Member).where(Member.discord_id.in_(ids)))).all()} if ids else {}
    # Several role changes in one week collapse into first rank -> last rank per member.
    changes:dict[int,dict]={}
    for log in (x for x in logs if x.action=="role_change" and x.target_id):
        before,after=top_rank((log.old_value or {}).get("roles")),top_rank((log.new_value or {}).get("roles"))
        entry=changes.setdefault(log.target_id,{"from":before,"at":log.created_at})
        entry["to"],entry["at"]=after,log.created_at
    promotions,demotions=[],[]
    for member_id,c in changes.items():
        old,new=c["from"],c.get("to")
        if old is new or (old and new and old.id==new.id) or new is None: continue
        item={"member_id":str(member_id),"member":names.get(member_id,str(member_id)),"from":old.name if old else "Unranked","from_id":str(old.discord_role_id) if old else "","to":new.name,"to_id":str(new.discord_role_id),"at":c["at"]}
        (promotions if old is None or new.position>old.position else demotions).append(item)
    kicks=[{"member_id":str(x.target_id),"member":names.get(x.target_id,str(x.target_id)),"reason":x.reason or "","by":names.get(x.actor_id) if x.actor_id else None,"at":x.created_at} for x in logs if x.action=="member_kicked"]
    wheels=(await db.scalars(select(Wheel).where(Wheel.created_at>=since).order_by(Wheel.created_at))).all()
    giveaways=[{"wheel_id":w.id,"title":w.title,"prize":w.prize,"entries":len(w.names or []),"winners":[x["name"] for x in (w.winners or [])],"at":w.created_at} for w in wheels if w.winners]
    return {"since":since,"promotions":promotions,"demotions":demotions,"kicks":kicks,"giveaways":giveaways}

# ---------------------------------------------------------------------------
# Tickets & Member Forms routes
# ---------------------------------------------------------------------------

@app.get("/api/member/tickets")
async def member_tickets(user: dict=Depends(member_user), db: AsyncSession=Depends(get_session)):
    rows = (await db.scalars(select(Ticket).where(Ticket.author_id==user["id"]).order_by(Ticket.created_at.desc()).limit(100))).all()
    return [{"id":r.id,"category":r.category,"title":r.title,"description":r.description,"target_name":r.target_name,"target_id":r.target_id,"is_anonymous":r.is_anonymous,"status":r.status,"staff_notes":r.staff_notes,"messages":r.messages or [],"created_at":r.created_at,"updated_at":r.updated_at} for r in rows]

@app.post("/api/member/tickets", status_code=201)
@limiter.limit("15/minute")
async def create_member_ticket(request: Request, data: TicketCreate, user: dict=Depends(member_user), db: AsyncSession=Depends(get_session)):
    ticket = Ticket(
        category=data.category,
        title=data.title,
        description=data.description,
        target_name=data.target_name,
        target_id=data.target_id,
        is_anonymous=data.is_anonymous,
        author_id=user["id"],
        status="open",
        messages=[],
    )
    db.add(ticket)
    await db.flush()
    author = None if data.is_anonymous else await db.get(Member, user["id"])
    actor_label = "Anonymous Member" if data.is_anonymous else (author.display_name if author else str(user["id"]))
    db.add(AuditLog(action="ticket_created", actor_id=None if data.is_anonymous else user["id"], target_id=None, old_value=None, new_value={"ticket_id": ticket.id, "category": data.category, "title": data.title, "is_anonymous": data.is_anonymous}, reason=f"New {data.category.replace('_',' ')} ticket submitted by {actor_label}"))
    await db.commit()
    return {"id": ticket.id, "ok": True}

@app.post("/api/member/tickets/{ticket_id}/reply")
@limiter.limit("30/minute")
async def reply_member_ticket(request: Request, ticket_id: int, data: TicketReply, user: dict=Depends(member_user), db: AsyncSession=Depends(get_session)):
    ticket = await db.get(Ticket, ticket_id)
    if not ticket or ticket.author_id != user["id"]: raise HTTPException(404, "Ticket not found")
    if ticket.status == "closed": raise HTTPException(400, "Ticket is closed")
    member = await db.get(Member, user["id"])
    sender_name = "Anonymous" if ticket.is_anonymous else (member.display_name if member else "Member")
    new_msg = {
        "sender_id": None if ticket.is_anonymous else str(user["id"]),  # anonymous tickets never reveal the author to staff
        "sender_name": sender_name,
        "is_staff": False,
        "text": data.text,
        "at": datetime.now(timezone.utc).isoformat(),
    }
    ticket.messages = [*(ticket.messages or []), new_msg]
    if ticket.status == "resolved": ticket.status = "open"
    await db.commit()
    return {"ok": True, "messages": ticket.messages}

@app.get("/api/admin/tickets")
async def admin_tickets(user: dict=Depends(require("members.read")), db: AsyncSession=Depends(get_session)):
    rows = (await db.scalars(select(Ticket).order_by(Ticket.created_at.desc()).limit(200))).all()
    author_ids = {r.author_id for r in rows}
    authors = {}
    if author_ids:
        people = (await db.scalars(select(Member).where(Member.discord_id.in_(author_ids)))).all()
        authors = {p.discord_id: {"username": p.username, "display_name": p.display_name, "avatar_url": p.avatar_url} for p in people}
    result = []
    for r in rows:
        author_info = None if r.is_anonymous else authors.get(r.author_id)
        result.append({
            "id": r.id,
            "category": r.category,
            "title": r.title,
            "description": r.description,
            "target_name": r.target_name,
            "target_id": r.target_id,
            "is_anonymous": r.is_anonymous,
            "author_id": None if r.is_anonymous else str(r.author_id),
            "author": author_info,
            "status": r.status,
            "staff_notes": r.staff_notes,
            "messages": anonymized(r.messages) if r.is_anonymous else r.messages or [],
            "created_at": r.created_at,
            "updated_at": r.updated_at,
        })
    return result

def anonymized(messages: list | None) -> list:
    """Member replies on anonymous tickets saved before the fix still hold the author's Discord ID."""
    return [{**m, "sender_id": None} if isinstance(m, dict) and not m.get("is_staff") else m for m in (messages or [])]

@app.post("/api/admin/tickets/{ticket_id}/reply")
@limiter.limit("60/minute")
async def admin_reply_ticket(request: Request, ticket_id: int, data: TicketReply, user: dict=Depends(require("members.read")), db: AsyncSession=Depends(get_session)):
    ticket = await db.get(Ticket, ticket_id)
    if not ticket: raise HTTPException(404, "Ticket not found")
    staff_member = await db.get(Member, user["id"])
    staff_name = staff_member.display_name if staff_member else "Staff"
    new_msg = {
        "sender_id": str(user["id"]),
        "sender_name": f"{staff_name} (Staff)",
        "is_staff": True,
        "text": data.text,
        "at": datetime.now(timezone.utc).isoformat(),
    }
    ticket.messages = [*(ticket.messages or []), new_msg]
    if ticket.status == "open": ticket.status = "in_progress"
    db.add(AuditLog(action="ticket_reply", actor_id=user["id"], target_id=ticket.author_id if not ticket.is_anonymous else None, old_value=None, new_value={"ticket_id": ticket.id, "title": ticket.title}, reason=f"Staff reply on ticket #{ticket.id}"))
    await db.commit()
    return {"ok": True, "messages": ticket.messages, "status": ticket.status}

@app.patch("/api/admin/tickets/{ticket_id}/status")
async def admin_update_ticket_status(ticket_id: int, data: TicketStatusUpdate, user: dict=Depends(require("members.read")), db: AsyncSession=Depends(get_session)):
    ticket = await db.get(Ticket, ticket_id)
    if not ticket: raise HTTPException(404, "Ticket not found")
    old_status = ticket.status
    ticket.status = data.status
    if data.staff_notes is not None: ticket.staff_notes = data.staff_notes
    db.add(AuditLog(action="ticket_status_changed", actor_id=user["id"], target_id=ticket.author_id if not ticket.is_anonymous else None, old_value={"status": old_status}, new_value={"status": data.status, "ticket_id": ticket.id, "title": ticket.title}, reason=f"Ticket #{ticket.id} status changed: {old_status} → {data.status}"))
    await db.commit()
    return {"ok": True, "status": ticket.status, "staff_notes": ticket.staff_notes}

@app.delete("/api/admin/tickets/{ticket_id}")
async def admin_delete_ticket(ticket_id: int, user: dict=Depends(require("admin")), db: AsyncSession=Depends(get_session)):
    ticket = await db.get(Ticket, ticket_id)
    if not ticket: raise HTTPException(404, "Ticket not found")
    db.add(AuditLog(action="ticket_deleted", actor_id=user["id"], target_id=None, old_value={"ticket_id": ticket.id, "title": ticket.title, "category": ticket.category}, new_value=None, reason=f"Ticket #{ticket.id} deleted by admin"))
    await db.delete(ticket)
    await db.commit()
    return {"ok": True}



# ---------------------------------------------------------------------------
# Steam account linking (member panel)
# ---------------------------------------------------------------------------
STEAM_PROFILE = re.compile(r"steamcommunity\.com/(profiles|id)/([^/?#]+)", re.I)
STEAM_ID32 = re.compile(r"^STEAM_[0-5]:([01]):(\d+)$", re.I)
STEAM_ID64_BASE = 76561197960265728

def steam64_to_steam32(steam_id64: str) -> str:
    val = int(steam_id64) - STEAM_ID64_BASE
    if val < 0:
        return ""
    y = val % 2
    z = (val - y) // 2
    return f"STEAM_0:{y}:{z}"

class SteamLink(BaseModel):
    steam: str = Field(min_length=2, max_length=200)  # SteamID32, SteamID64, or a steamcommunity.com profile link

async def resolve_steam(value:str) -> dict:
    """Turn a SteamID32, SteamID64, or profile link into {steam_id64, steam_id32, persona_name, avatar_url, profile_url}."""
    value=value.strip(); match=STEAM_PROFILE.search(value); match32=STEAM_ID32.match(value); vanity=None
    if re.fullmatch(r"\d{17}",value):
        if int(value) < STEAM_ID64_BASE:
            raise HTTPException(400,"Invalid SteamID64 value.")
        steam_id=value
    elif match32:
        y = int(match32.group(1))
        z = int(match32.group(2))
        steam_id = str(STEAM_ID64_BASE + (z * 2) + y)
    elif match and match.group(1).lower()=="profiles" and re.fullmatch(r"\d{17}",match.group(2)): steam_id=match.group(2)
    elif match: steam_id,vanity=None,match.group(2)
    else: raise HTTPException(400,"Enter a valid SteamID32 (STEAM_0:1:…), 17-digit SteamID64 (7656…), or Steam profile link.")
    if not cfg.steam_api_key:
        if vanity: raise HTTPException(400,"Custom profile links can't be resolved right now. Use a SteamID32 or 17-digit SteamID64 instead.")
        return {"steam_id64":steam_id,"steam_id32":steam64_to_steam32(steam_id),"persona_name":None,"avatar_url":None,"profile_url":f"https://steamcommunity.com/profiles/{steam_id}"}
    async with httpx.AsyncClient(timeout=10) as client:
        try:
            if vanity:
                data=(await client.get("https://api.steampowered.com/ISteamUser/ResolveVanityURL/v1/",params={"key":cfg.steam_api_key,"vanityurl":vanity})).json().get("response",{})
                if data.get("success")!=1: raise HTTPException(404,"No Steam profile uses that custom link.")
                steam_id=data["steamid"]
            players=(await client.get("https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v0002/",params={"key":cfg.steam_api_key,"steamids":steam_id})).json().get("response",{}).get("players",[])
        except httpx.HTTPError: raise HTTPException(502,"Steam could not be reached. Try again in a moment.")
    if not players: raise HTTPException(404,"No Steam profile has that SteamID.")
    p=players[0]
    return {"steam_id64":steam_id,"steam_id32":steam64_to_steam32(steam_id),"persona_name":p.get("personaname"),"avatar_url":p.get("avatarfull"),"profile_url":p.get("profileurl") or f"https://steamcommunity.com/profiles/{steam_id}"}

@app.post("/api/member/steam/lookup")
@limiter.limit("20/minute")
async def member_steam_lookup(request:Request,data:SteamLink,user:dict=Depends(member_user)):
    return await resolve_steam(data.steam)

@app.put("/api/member/steam")
@limiter.limit("10/minute")
async def member_steam_link(request:Request,data:SteamLink,user:dict=Depends(member_user),db:AsyncSession=Depends(get_session)):
    profile=await resolve_steam(data.steam)
    owner=await db.scalar(select(Member).where(Member.steam_id64==profile["steam_id64"],Member.discord_id!=user["id"]))
    if owner: raise HTTPException(409,"That Steam account is already linked to another member. Ask staff if this is wrong.")
    member=await db.get(Member,user["id"]); old=member.steam_id64
    member.steam_id64=profile["steam_id64"]
    active=await db.scalar(select(Blacklist).where(Blacklist.steam_id64==profile["steam_id64"],Blacklist.active.is_(True)))
    await add_audit(db,"steam_linked",user["id"],user["id"],old={"steam_id64":old} if old else None,new={"steam_id64":profile["steam_id64"],"persona_name":profile["persona_name"],"profile_url":profile["profile_url"],"avatar_url":profile["avatar_url"],"blacklisted":bool(active),"blacklist_id":active.public_id if active else None,"blacklist_reason":active.reason if active else None},reason="Member linked a Steam account"+(f" (matches blacklist {active.public_id})" if active else ""))
    await db.commit(); return {**profile,"blacklisted":bool(active)}

@app.delete("/api/member/steam")
async def member_steam_unlink(user:dict=Depends(member_user),db:AsyncSession=Depends(get_session)):
    member=await db.get(Member,user["id"])
    if not member.steam_id64: return {"ok":True}
    old=member.steam_id64; member.steam_id64=None
    await add_audit(db,"steam_unlinked",user["id"],user["id"],old={"steam_id64":old},new={"by":"member"},reason="Member unlinked their own Steam account")
    await db.commit(); return {"ok":True}


# ---------------------------------------------------------------------------
# Weekly meeting forms
# ---------------------------------------------------------------------------
class MeetingFormPayload(BaseModel):
    attendance: Literal["yes","maybe","no"]
    absence_reason: str | None = Field(default=None, max_length=1000)
    topics: str | None = Field(default=None, max_length=3000)
    suggestions: str | None = Field(default=None, max_length=3000)
    concerns: str | None = Field(default=None, max_length=3000)
    shoutouts: str | None = Field(default=None, max_length=1500)

class MeetingReview(BaseModel):
    status: Literal["approved","rejected","pending"]
    staff_note: str | None = Field(default=None, max_length=1000)

def meeting_form_payload(row:MeetingForm, member:Member|None=None, staff:bool=False) -> dict:
    data={"id":row.id,"meeting_date":row.meeting_date.isoformat(),"attendance":row.attendance,"absence_reason":row.absence_reason,"topics":row.topics,"suggestions":row.suggestions,"concerns":row.concerns,"shoutouts":row.shoutouts,"status":row.status,"staff_note":row.staff_note,"reviewed_at":row.reviewed_at,"created_at":row.created_at,"updated_at":row.updated_at}
    if staff: data.update({"member_id":str(row.member_id),"member":{"display_name":member.display_name,"username":member.username,"avatar_url":member.avatar_url,"steam_id64":member.steam_id64} if member else None,"reviewed_by":str(row.reviewed_by) if row.reviewed_by else None})
    return data

@app.get("/api/member/meeting-form")
async def member_meeting_form(user:dict=Depends(member_user),db:AsyncSession=Depends(get_session)):
    info=meetings.schedule_info(cfg=await setting_value(db,"meeting_config"))
    row=await db.scalar(select(MeetingForm).where(MeetingForm.meeting_date==date.fromisoformat(info["meeting_date"]),MeetingForm.member_id==user["id"]))
    past=(await db.scalars(select(MeetingForm).where(MeetingForm.member_id==user["id"],MeetingForm.meeting_date<date.fromisoformat(info["meeting_date"])).order_by(MeetingForm.meeting_date.desc()).limit(8))).all()
    return {"schedule":info,"form":meeting_form_payload(row) if row else None,"history":[meeting_form_payload(r) for r in past]}

@app.put("/api/member/meeting-form")
@limiter.limit("10/minute")
async def member_meeting_form_submit(request:Request,data:MeetingFormPayload,user:dict=Depends(member_user),db:AsyncSession=Depends(get_session)):
    info=meetings.schedule_info(cfg=await setting_value(db,"meeting_config"))
    if not info["forms_open"]: raise HTTPException(409,"This meeting has started, so its form is closed. The next one opens after the meeting.")
    if data.attendance=="no" and not (data.absence_reason or "").strip(): raise HTTPException(422,"Tell staff why you can't attend.")
    meeting_day=date.fromisoformat(info["meeting_date"])
    row=await db.scalar(select(MeetingForm).where(MeetingForm.meeting_date==meeting_day,MeetingForm.member_id==user["id"]))
    if row and row.status!="pending": raise HTTPException(409,f"Staff already {'declined' if row.status=='rejected' else row.status} your form, so it can no longer be changed. Ask staff if something needs updating.")
    values={k:(v.strip() or None) if isinstance(v,str) else v for k,v in data.model_dump().items()}
    if row is None: row=MeetingForm(meeting_date=meeting_day,member_id=user["id"],**values); db.add(row)
    else:
        for k,v in values.items(): setattr(row,k,v)  # only pending forms get here; reviewed ones are locked above
    await db.commit(); await db.refresh(row)
    return meeting_form_payload(row)

@app.get("/api/meeting-forms")
async def staff_meeting_forms(meeting_date:date|None=None,user:dict=Depends(require("meetings.manage")),db:AsyncSession=Depends(get_session)):
    info=meetings.schedule_info(cfg=await setting_value(db,"meeting_config")); day=meeting_date or date.fromisoformat(info["meeting_date"])
    rows=(await db.scalars(select(MeetingForm).where(MeetingForm.meeting_date==day).order_by(MeetingForm.created_at))).all()
    members={m.discord_id:m for m in (await db.scalars(select(Member).where(Member.discord_id.in_([r.member_id for r in rows])))).all()} if rows else {}
    dates=(await db.scalars(select(MeetingForm.meeting_date).distinct().order_by(MeetingForm.meeting_date.desc()).limit(12))).all()
    role=meetings_reminder_role()
    reminded=await db.scalar(select(func.count()).select_from(Member).where(Member.left_at.is_(None),Member.discord_roles.cast(JSONB).contains([role]))) if role else 0
    return {"schedule":info,"meeting_date":day.isoformat(),"dates":sorted({*[d.isoformat() for d in dates],info["meeting_date"]},reverse=True),"reminder_recipients":reminded,"forms":[meeting_form_payload(r,members.get(r.member_id),staff=True) for r in rows]}

@app.patch("/api/meeting-forms/{form_id}")
async def review_meeting_form(form_id:int,data:MeetingReview,user:dict=Depends(require("meetings.manage")),db:AsyncSession=Depends(get_session)):
    row=await db.get(MeetingForm,form_id)
    if not row: raise HTTPException(404,"Meeting form not found")
    old=row.status
    row.status,row.staff_note=data.status,(data.staff_note or "").strip() or None
    row.reviewed_by,row.reviewed_at=(None,None) if data.status=="pending" else (user["id"],datetime.now(timezone.utc))
    await add_audit(db,f"meeting_form_{data.status}",user["id"],row.member_id,old={"status":old},new={"form_id":row.id,"meeting_date":row.meeting_date.isoformat(),"status":data.status},reason=row.staff_note or f"Meeting form {data.status}")
    await db.commit(); await db.refresh(row)  # updated_at changed in the database
    return meeting_form_payload(row)

def meetings_reminder_role() -> int:
    return int(os.getenv("MEETING_REMINDER_ROLE_ID","1516016434059149472") or 0)

class MeetingSettings(BaseModel):
    weekday: int = Field(ge=0, le=6)
    time: str = Field(pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    reminder_minutes: int = Field(ge=5, le=1440)
    timezone: str | None = None
    every: int = Field(default=1, ge=1, le=365)
    unit: Literal["days","weeks"] = "weeks"
    anchor: date | None = None
    dm_reminders: bool = True

@app.get("/api/meeting/settings")
async def meeting_settings(user:dict=Depends(require("meetings.manage")),db:AsyncSession=Depends(get_session)):
    cfg=await setting_value(db,"meeting_config")
    tz,weekday,at,minutes=meetings.resolve(cfg)
    days=meetings.interval(cfg); weeks=days%7==0
    return {"weekday":weekday,"time":f"{at:%H:%M}","reminder_minutes":minutes,"timezone":str(tz),
        "every":days//7 if weeks else days,"unit":"weeks" if weeks else "days",
        "anchor":cfg.get("anchor") or (None if days==7 else meetings.DEFAULT_ANCHOR.isoformat()),
        "dm_reminders":cfg.get("dm_reminders",True),"skip":sorted(meetings.skipped(cfg)),"upcoming":meetings.upcoming(cfg=cfg)}

@app.put("/api/meeting/settings")
async def update_meeting_settings(data:MeetingSettings,user:dict=Depends(require("meetings.manage")),db:AsyncSession=Depends(get_session)):
    if data.timezone:
        try: ZoneInfo(data.timezone)
        except Exception: raise HTTPException(422,"Unknown timezone")
    days=data.every*(7 if data.unit=="weeks" else 1)
    if days!=7 and not data.anchor: raise HTTPException(422,"Pick the date of the first meeting when it is not every week.")
    old=await setting_value(db,"meeting_config")
    new=data.model_dump(exclude_none=True,exclude={"every","unit","anchor"})|{"interval_days":days}
    if data.anchor: new["anchor"]=data.anchor.isoformat()
    today=datetime.now(ZoneInfo(data.timezone) if data.timezone else meetings.resolve(None)[0]).date().isoformat()
    kept=sorted(d for d in meetings.skipped(old) if d>=today)  # PUT replaces the JSON, so carry the skips over (minus past ones)
    if kept: new["skip"]=kept
    row=await db.get(Setting,"meeting_config")
    if row is None: db.add(Setting(key="meeting_config",value=new))
    else: row.value=new
    if old!=new: await add_audit(db,"meeting_settings_updated",user["id"],None,old=old,new=new,reason="Weekly meeting schedule changed")
    await db.commit(); return {"updated":True}

class MeetingSkip(BaseModel):
    date: date
    notify: bool = False

async def save_skips(db:AsyncSession,cfg:dict,skip:set[str]):
    new={k:v for k,v in cfg.items() if k!="skip"}|({"skip":sorted(skip)} if skip else {})
    row=await db.get(Setting,"meeting_config")
    if row is None: db.add(Setting(key="meeting_config",value=new))
    else: row.value=new

@app.post("/api/meeting/skip")
async def skip_meeting(data:MeetingSkip,user:dict=Depends(require("meetings.manage")),db:AsyncSession=Depends(get_session)):
    cfg=await setting_value(db,"meeting_config")
    start=meetings.meeting_start(data.date,cfg)
    if not meetings.is_occurrence(data.date,cfg): raise HTTPException(422,"That day is not a meeting day.")
    if start+meetings.MEETING_LENGTH<=datetime.now(timezone.utc): raise HTTPException(422,"That meeting is already over.")
    skip=meetings.skipped(cfg)|{data.date.isoformat()}
    await save_skips(db,cfg,skip)
    await add_audit(db,"meeting_skipped",user["id"],None,new={"date":data.date.isoformat(),"notify":data.notify},reason=f"Meeting on {data.date.isoformat()} skipped")
    action_id=None
    if data.notify:
        action=ManagedAction(action="meeting_skip_dm",actor_id=user["id"],payload={"meeting":start.isoformat()})
        db.add(action); await db.flush(); action_id=action.id
    await db.commit()
    return {"skipped":True,"notify":data.notify,"action_id":action_id}

@app.delete("/api/meeting/skip/{day}")
async def unskip_meeting(day:date,user:dict=Depends(require("meetings.manage")),db:AsyncSession=Depends(get_session)):
    cfg=await setting_value(db,"meeting_config"); skip=meetings.skipped(cfg)
    if day.isoformat() not in skip: raise HTTPException(404,"That meeting is not skipped.")
    await save_skips(db,cfg,skip-{day.isoformat()})
    await add_audit(db,"meeting_unskipped",user["id"],None,old={"date":day.isoformat()},reason=f"Meeting on {day.isoformat()} un-skipped")
    await db.commit(); return {"skipped":False}

class CustomMeetingIn(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    scheduled_at: datetime
    audience: Literal["everyone","officers"]

def custom_meeting_payload(m:CustomMeeting) -> dict:
    s=m.scheduled_at
    if s.tzinfo is None: s=s.replace(tzinfo=timezone.utc)
    return {"id":m.id,"title":m.title,"scheduled_at":m.scheduled_at,"audience":m.audience,"created_by":str(m.created_by),"created_at":m.created_at,"reminder_sent":m.reminder_sent,"past":s<datetime.now(timezone.utc)}

@app.get("/api/meeting/custom")
async def list_custom_meetings(user:dict=Depends(require("meetings.manage")),db:AsyncSession=Depends(get_session)):
    rows=(await db.scalars(select(CustomMeeting).order_by(CustomMeeting.scheduled_at.desc()).limit(50))).all()
    return [custom_meeting_payload(m) for m in rows]

@app.post("/api/meeting/custom")
async def create_custom_meeting(data:CustomMeetingIn,user:dict=Depends(require("meetings.manage")),db:AsyncSession=Depends(get_session)):
    at=data.scheduled_at if data.scheduled_at.tzinfo else data.scheduled_at.replace(tzinfo=timezone.utc)
    if at<=datetime.now(timezone.utc): raise HTTPException(422,"Pick a time in the future")
    row=CustomMeeting(title=data.title.strip(),scheduled_at=at,audience=data.audience,created_by=user["id"])
    db.add(row); await db.flush()
    await add_audit(db,"custom_meeting_created",user["id"],None,new={"id":row.id,"title":row.title,"scheduled_at":at.isoformat(),"audience":row.audience},reason=f"Custom meeting created: {row.title}")
    await db.commit(); await db.refresh(row)
    return custom_meeting_payload(row)

@app.delete("/api/meeting/custom/{meeting_id}")
async def delete_custom_meeting(meeting_id:int,user:dict=Depends(require("meetings.manage")),db:AsyncSession=Depends(get_session)):
    row=await db.get(CustomMeeting,meeting_id)
    if not row: raise HTTPException(404,"Custom meeting not found")
    await add_audit(db,"custom_meeting_deleted",user["id"],None,old={"id":row.id,"title":row.title},reason=f"Custom meeting deleted: {row.title}")
    await db.delete(row); await db.commit(); return {"deleted":True}

def history_row(key:str,start:datetime,title:str|None,audience:str|None,counts:dict,skipped:bool=False) -> dict:
    c=counts or {}
    return {"id":key,"date":start.isoformat(),"type":"custom" if key[0]=="c" else "weekly","title":title,"audience":audience,
        "status":"skipped" if skipped else "past" if start+meetings.MEETING_LENGTH<datetime.now(timezone.utc) else "upcoming",
        "attendance_count":c.get("yes",0),"maybe_count":c.get("maybe",0),"no_count":c.get("no",0),"total_count":sum(c.values())}

async def history_counts(db:AsyncSession) -> dict:
    out:dict={}
    for d,a,n in (await db.execute(select(MeetingForm.meeting_date,MeetingForm.attendance,func.count()).group_by(MeetingForm.meeting_date,MeetingForm.attendance))).all():
        out.setdefault(d,{})[a]=n
    return out

def custom_start(m:CustomMeeting) -> datetime:
    s=m.scheduled_at
    return s.replace(tzinfo=timezone.utc) if s.tzinfo is None else s

@app.get("/api/meeting/history")
async def meeting_history(date_from:date|None=None,date_to:date|None=None,type:Literal["weekly","custom"]|None=None,status:Literal["past","upcoming","skipped"]|None=None,attendance:Literal["yes","maybe","no"]|None=None,member_id:int|None=None,form_status:Literal["pending","approved","rejected"]|None=None,user:dict=Depends(require("meetings.manage")),db:AsyncSession=Depends(get_session)):
    cfg=await setting_value(db,"meeting_config"); counts=await history_counts(db)
    first=meetings.next_meeting(cfg=cfg).date()
    skip=meetings.skipped(cfg); step=timedelta(days=meetings.interval(cfg))
    days={first-step*i for i in range(53)}|set(counts)|{date.fromisoformat(s) for s in skip}
    form_filter=[c for c in (MeetingForm.attendance==attendance if attendance else None,MeetingForm.member_id==member_id if member_id is not None else None,MeetingForm.status==form_status if form_status else None) if c is not None]
    if form_filter: days&=set((await db.scalars(select(MeetingForm.meeting_date).where(*form_filter).distinct())).all())
    rows=[history_row(f"w-{d.isoformat()}",meetings.meeting_start(d,cfg),None,None,counts.get(d,{}),d.isoformat() in skip) for d in days] if type!="custom" else []
    if type!="weekly" and not form_filter:
        rows+=[history_row(f"c-{m.id}",custom_start(m),m.title,m.audience,{}) for m in (await db.scalars(select(CustomMeeting))).all()]
    rows=[r for r in rows if (not status or r["status"]==status) and (not date_from or r["date"][:10]>=date_from.isoformat()) and (not date_to or r["date"][:10]<=date_to.isoformat())]
    return sorted(rows,key=lambda r:datetime.fromisoformat(r["date"]),reverse=True)

@app.get("/api/meeting/history/{key}")
async def meeting_history_detail(key:str,user:dict=Depends(require("meetings.manage")),db:AsyncSession=Depends(get_session)):
    cfg=await setting_value(db,"meeting_config"); forms=[]
    try:
        kind,val=key.split("-",1)
        if kind=="w":
            day=date.fromisoformat(val); start=meetings.meeting_start(day,cfg)
            row=history_row(key,start,None,None,(await history_counts(db)).get(day,{}),day.isoformat() in meetings.skipped(cfg))
            rows=(await db.scalars(select(MeetingForm).where(MeetingForm.meeting_date==day).order_by(MeetingForm.created_at))).all()
            members={m.discord_id:m for m in (await db.scalars(select(Member).where(Member.discord_id.in_([r.member_id for r in rows])))).all()} if rows else {}
            forms=[meeting_form_payload(r,members.get(r.member_id),staff=True) for r in rows]
        elif kind=="c":
            m=await db.get(CustomMeeting,int(val))
            if not m: raise ValueError
            start=custom_start(m); row=history_row(key,start,m.title,m.audience,{})
        else: raise ValueError
    except ValueError: raise HTTPException(404,"Meeting not found")
    notes=(await db.scalars(select(Announcement).where(Announcement.published.is_(True),Announcement.published_at>=start-timedelta(hours=24),Announcement.published_at<=start+timedelta(hours=24)).order_by(Announcement.published_at))).all()
    return {"meeting":row,"forms":forms,"announcements":[{"id":a.id,"title":a.title,"body":a.body,"kind":a.kind,"published_at":a.published_at} for a in notes]}

class MeetingTestDm(BaseModel):
    mode: Literal["me","targets"]
    user_ids: list[str] = []
    role_ids: list[str] = []

@app.post("/api/meeting/send-test-dm")
async def meeting_send_test_dm(data:MeetingTestDm,user:dict=Depends(require("meetings.manage")),db:AsyncSession=Depends(get_session)):
    user_ids=[str(user["id"])] if data.mode=="me" else data.user_ids
    if not user_ids and not data.role_ids: raise HTTPException(422,"Pick at least one member or role")
    action=ManagedAction(action="meeting_test_dm",actor_id=user["id"],payload={"user_ids":user_ids,"role_ids":data.role_ids})
    db.add(action); await db.commit(); await db.refresh(action)
    return {"action_id":action.id}



# ---------------------------------------------------------------------------
# Staff: unlink a member's Steam account
# ---------------------------------------------------------------------------
class SteamUnlinkRequest(BaseModel):
    reason: str = Field(min_length=3, max_length=1000)

@app.post("/api/members/{discord_id}/steam/unlink")
@limiter.limit("20/minute")
async def staff_unlink_steam(request:Request,discord_id:int,data:SteamUnlinkRequest,user:dict=Depends(require("members.rank")),db:AsyncSession=Depends(get_session)):
    member=await db.get(Member,discord_id)
    if not member: raise HTTPException(404,"Member not found")
    if not member.steam_id64: raise HTTPException(409,"This member has no linked Steam account.")
    old=member.steam_id64
    blacklist=await db.scalar(select(Blacklist).where(Blacklist.steam_id64==old,Blacklist.active.is_(True)))
    linked=await db.scalar(select(AuditLog).where(AuditLog.action=="steam_linked",AuditLog.target_id==discord_id).order_by(AuditLog.created_at.desc()))
    member.steam_id64=None
    snapshot=(linked.new_value or {}) if linked else {}
    await add_audit(db,"steam_unlinked_by_staff",user["id"],discord_id,
        old={"steam_id64":old,"persona_name":snapshot.get("persona_name"),"profile_url":snapshot.get("profile_url") or f"https://steamcommunity.com/profiles/{old}","linked_at":linked.created_at.isoformat() if linked else None},
        new={"by":"staff","member_name":member.display_name,"member_username":member.username,"blacklisted":bool(blacklist),"blacklist_id":blacklist.public_id if blacklist else None},
        reason=data.reason.strip())
    await db.commit(); return {"ok":True}

@app.put("/api/members/{discord_id}/game-name")
@limiter.limit("20/minute")
async def staff_set_game_name(request:Request,discord_id:int,data:GameName,user:dict=Depends(require("members.rank")),db:AsyncSession=Depends(get_session)):
    member=await db.get(Member,discord_id)
    if not member: raise HTTPException(404,"Member not found")
    old,member.game_name=member.game_name,game_alerts.clean_name(data.game_name or "") or None
    await add_audit(db,"game_name_set",user["id"],discord_id,old={"game_name":old},new={"game_name":member.game_name})
    await db.commit(); return {"game_name":member.game_name}


# ---------------------------------------------------------------------------
# Discord channel settings (the bot applies these within a minute)
# ---------------------------------------------------------------------------
class ChannelSettingsUpdate(BaseModel):
    values: dict[str, str | None]

async def setting_value(db:AsyncSession,key:str) -> dict:
    row=await db.get(Setting,key)
    return dict(row.value or {}) if row else {}

@app.get("/api/channel-settings")
async def channel_settings(user:dict=Depends(require("admin")),db:AsyncSession=Depends(get_session)):
    overrides,defaults,guild=await setting_value(db,"channel_overrides"),await setting_value(db,"channel_defaults"),await setting_value(db,"guild_text_channels")
    items=[{**item,"default":str(defaults[item["key"]]) if defaults.get(item["key"]) else None,"override":str(overrides[item["key"]]) if overrides.get(item["key"]) else None} for item in CHANNEL_SETTINGS]
    for item in items: item["value"]=item["override"] or item["default"]
    return {"settings":items,"channels":guild.get("channels",[]),"synced_at":guild.get("updated_at"),"bot_reported":bool(defaults),"changelog":await setting_value(db,"changelog_status")}

@app.put("/api/channel-settings")
async def update_channel_settings(data:ChannelSettingsUpdate,user:dict=Depends(require("admin")),db:AsyncSession=Depends(get_session)):
    unknown=set(data.values)-CHANNEL_KEYS
    if unknown: raise HTTPException(422,f"Unknown channel setting: {', '.join(sorted(unknown))}")
    for key,value in data.values.items():
        if value and not re.fullmatch(r"[0-9]{15,21}",str(value)): raise HTTPException(422,f"{key} must be a Discord channel ID")
    row=await db.get(Setting,"channel_overrides"); old=dict(row.value or {}) if row else {}
    new={**old}
    for key,value in data.values.items():
        if value: new[key]=str(value)
        else: new.pop(key,None)  # empty = back to the default from the code / .env
    if row is None: db.add(Setting(key="channel_overrides",value=new))
    else: row.value=new
    changed={k:{"from":old.get(k),"to":new.get(k)} for k in CHANNEL_KEYS if old.get(k)!=new.get(k)}
    if changed: await add_audit(db,"channels_updated",user["id"],None,old={k:v["from"] for k,v in changed.items()},new={k:v["to"] for k,v in changed.items()},reason=f"Discord channels changed: {', '.join(sorted(changed))}")
    await db.commit(); return {"ok":True,"changed":sorted(changed)}

class TempPartySettings(BaseModel):
    max_hours: int = Field(ge=1, le=TEMP_PARTY_CEILING_HOURS)

async def temp_party_max(db:AsyncSession) -> int:
    return (await setting_value(db,"temp_party")).get("max_hours",TEMP_PARTY_DEFAULT_MAX_HOURS)

@app.get("/api/temp-party/settings")
async def temp_party_settings(user:dict=Depends(require("admin")),db:AsyncSession=Depends(get_session)):
    return {"max_hours":await temp_party_max(db),"ceiling":TEMP_PARTY_CEILING_HOURS}

@app.put("/api/temp-party/settings")
async def update_temp_party_settings(data:TempPartySettings,user:dict=Depends(require("admin")),db:AsyncSession=Depends(get_session)):
    old=await temp_party_max(db)
    row=await db.get(Setting,"temp_party")
    if row is None: db.add(Setting(key="temp_party",value={"max_hours":data.max_hours}))
    else: row.value={**(row.value or {}),"max_hours":data.max_hours}
    if old!=data.max_hours: await add_audit(db,"temp_party_settings_updated",user["id"],None,old={"max_hours":old},new={"max_hours":data.max_hours},reason=f"Temp party max duration changed from {old}h to {data.max_hours}h")
    await db.commit(); return {"updated":True}

# ---------------------------------------------------------------------------
# Mutiny Staff Hub
# ---------------------------------------------------------------------------
async def mutiny_staff_user(request: Request, db: AsyncSession = Depends(get_session)) -> dict:
    raw = request.cookies.get("phoenix_session")
    try: user = serializer.loads(raw, max_age=SESSION_MAX_AGE) if raw else None
    except BadSignature: user = None
    if not user: raise HTTPException(401, "Login required")
    member = await db.get(Member, user["id"])
    if not member or member.left_at is not None:
        raise HTTPException(403, "You must be an active Phoenix Order / Mutiny member")
    ranks = (await db.scalars(select(Rank).where(Rank.active.is_(True), Rank.discord_role_id.in_(member.discord_roles or [])))).all()
    all_perms = set()
    for r in ranks:
        if r.permissions: all_perms.update(r.permissions)
    mutiny_setting = await setting_value(db, "mutiny_staff")
    mutiny_role_ids = {int(x) for x in mutiny_setting.get("role_ids", []) if str(x).isdigit()} | set(MUTINY_STAFF_ROLES.keys())
    member_roles_set = {int(x) for x in (member.discord_roles or []) if str(x).isdigit()}
    has_mutiny_role = bool(mutiny_role_ids & member_roles_set)
    is_owner = user["id"] in OWNER_DISCORD_IDS or (member.username and member.username.lower() in {n.lower() for n in OWNER_DISCORD_NAMES})
    if is_owner:
        all_perms.add("admin")
        all_perms.add("mutiny.staff")
    elif "admin" not in all_perms and "mutiny.staff" not in all_perms and not has_mutiny_role:
        raise HTTPException(403, "Mutiny Staff clearance required. An authorized staff member must grant you the Mutiny Staff role.")
    highest = max(ranks, key=lambda r: r.position, default=None)
    mutiny_tier = resolve_mutiny_tier(list(member_roles_set), all_perms)
    if is_owner and not mutiny_tier:
        mutiny_tier = {"key": "hadmin", "name": "Head Admin", "short": "Head Admin", "level": 6, "can_ban": True, "can_train": True, "color": "red"}
    return {**user, "member": member, "highest_rank": highest, "permissions": all_perms, "ranks": ranks, "mutiny_role": mutiny_tier}

@app.get("/api/mutiny/me")
async def mutiny_me(response: Response, data: dict = Depends(mutiny_staff_user), db: AsyncSession = Depends(get_session)):
    member: Member = data["member"]
    refresh_session_cookie(response, member.discord_id, member.discord_roles or [])
    steam_info = None
    if member.steam_id64:
        try:
            steam_info = await resolve_steam(member.steam_id64)
        except Exception:
            steam_info = {
                "steam_id64": member.steam_id64,
                "persona_name": None,
                "avatar_url": None,
                "profile_url": f"https://steamcommunity.com/profiles/{member.steam_id64}"
            }
    highest = data.get("highest_rank")
    mutiny_role = data.get("mutiny_role")
    role_rows = (await db.scalars(select(DiscordRole).where(DiscordRole.discord_role_id.in_(member.discord_roles or [])).order_by(DiscordRole.position.desc()))).all() if member.discord_roles else []
    held_mutiny_roles = [
        {**MUTINY_STAFF_ROLES[int(rid)], "role_id": str(rid)}
        for rid in (member.discord_roles or [])
        if str(rid).isdigit() and int(rid) in MUTINY_STAFF_ROLES
    ]
    held_mutiny_roles.sort(key=lambda r: r["level"], reverse=True)
    return {
        "discord": {
            "id": str(member.discord_id),
            "username": member.username,
            "display_name": member.display_name,
            "avatar_url": member.avatar_url,
            "joined_at": member.joined_at.isoformat() if member.joined_at else None,
            "status": member.status,
            "roles": [str(x) for x in (member.discord_roles or [])],
            "role_badges": [{"id": str(r.discord_role_id), "name": r.name, "color": r.color} for r in role_rows],
        },
        "steam": steam_info,
        "rank": {
            "name": mutiny_role["name"] if mutiny_role else (highest.name if highest else "Mutiny Staff"),
            "position": mutiny_role["level"] if mutiny_role else (highest.position if highest else 1),
            "role_id": str(highest.discord_role_id) if highest else None,
        },
        "mutiny_role": mutiny_role,
        "mutiny_roles": held_mutiny_roles,
        "permissions": list(data.get("permissions") or []),
    }

@app.post("/api/mutiny/steam/lookup")
@limiter.limit("30/minute")
async def mutiny_steam_lookup(request: Request, data: SteamLink, user: dict = Depends(mutiny_staff_user)):
    return await resolve_steam(data.steam)

@app.get("/api/mutiny/settings")
async def get_mutiny_settings(user: dict = Depends(require("admin")), db: AsyncSession = Depends(get_session)):
    setting = await setting_value(db, "mutiny_staff")
    return {"role_ids": [str(x) for x in setting.get("role_ids", [])]}

@app.put("/api/mutiny/settings")
async def update_mutiny_settings(data: dict, user: dict = Depends(require("admin")), db: AsyncSession = Depends(get_session)):
    row = await db.get(Setting, "mutiny_staff")
    if not row:
        row = Setting(key="mutiny_staff", value=data)
        db.add(row)
    else:
        row.value = data
    await add_audit(db, "mutiny_settings_updated", user["id"], new=data, reason="Mutiny staff configuration updated")
    await db.commit()
    return {"ok": True}

MUTINY_CREDIT_TASKS: dict[str, dict] = {
    "general_support": {"label": "General Support", "credits": 2, "min_level": 1},
    "compensation_req": {"label": "Compensation Request", "credits": 3, "min_level": 1},
    "player_report": {"label": "Player Report", "credits": 4, "min_level": 1},
    "staff_report": {"label": "Staff Report", "credits": 5, "min_level": 1},
    "warn_ban_appeal": {"label": "Warn / Ban Appeal", "credits": 4, "min_level": 1},
    "staff_interview": {"label": "Staff Interview", "credits": 3, "min_level": 1},
    "staff_training": {"label": "Staff Training", "credits": 12, "min_level": 1},
    "interview_overview": {"label": "Interview Overview (Admin+)", "credits": 1, "min_level": 4},
    "training_overview": {"label": "Training Overview (Admin+)", "credits": 5, "min_level": 4},
    "event": {"label": "Event", "credits": None, "min_level": 1},
    "admin_tasks": {"label": "Admin Tasks", "credits": None, "min_level": 1},
}

class MutinyCreditClaimCreate(BaseModel):
    task_key: str = Field(min_length=1, max_length=64)
    custom_credits: int | None = Field(default=None, ge=1, le=200)
    reference: str = Field(min_length=1, max_length=250)
    submitting_as: str | None = Field(default=None, max_length=120)
    steam_id64: str | None = Field(default=None, max_length=32)

async def build_mutiny_sit_credits_payload(user: dict, db: AsyncSession) -> dict:
    uid = user["id"]
    sits_since, _ = await counters_since(db, f"sit_reset:{uid}")
    if sits_since.tzinfo is None:
        sits_since = sits_since.replace(tzinfo=timezone.utc)
    in_game_sits = await db.scalar(
        select(func.count())
        .select_from(GameAlert)
        .where(GameAlert.kind == "sit", GameAlert.reporter_id == uid, GameAlert.created_at >= sits_since)
    ) or 0
    row = await db.get(Setting, f"mutiny_credits:{uid}")
    all_claims = list((row.value or {}).get("claims", [])) if row else []
    active_claims = []
    for c in all_claims:
        try:
            dt = datetime.fromisoformat(c["created_at"])
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=timezone.utc)
            if dt >= sits_since:
                active_claims.append(c)
        except Exception:
            active_claims.append(c)
    active_claims.sort(key=lambda c: c.get("created_at", ""), reverse=True)
    ticket_credits = sum(int(c.get("credits", 0)) for c in active_claims)
    return {
        "in_game_sits": int(in_game_sits),
        "ticket_credits": int(ticket_credits),
        "combined_sits": int(in_game_sits) + int(ticket_credits),
        "sits_since": sits_since.isoformat(),
        "claims": active_claims,
    }

@app.get("/api/mutiny/sit-credits")
async def get_mutiny_sit_credits(user: dict = Depends(mutiny_staff_user), db: AsyncSession = Depends(get_session)):
    return await build_mutiny_sit_credits_payload(user, db)

@app.post("/api/mutiny/sit-credits")
@limiter.limit("30/minute")
async def create_mutiny_sit_credit(
    request: Request,
    data: MutinyCreditClaimCreate,
    user: dict = Depends(mutiny_staff_user),
    db: AsyncSession = Depends(get_session),
):
    task = MUTINY_CREDIT_TASKS.get(data.task_key)
    if not task:
        raise HTTPException(422, "Unknown task type selected.")
    staff_level = int((user.get("mutiny_role") or {}).get("level") or 1)
    if staff_level < int(task["min_level"]):
        raise HTTPException(403, f"{task['label']} requires Admin+ clearance.")
    if task["credits"] is None:
        if not data.custom_credits or data.custom_credits < 1:
            raise HTTPException(422, "Please enter how many credits were given for Event / Admin Tasks.")
        credits = int(data.custom_credits)
    else:
        credits = int(task["credits"])

    ref = data.reference.strip()
    if not ref:
        raise HTTPException(422, "Ticket number or member trained is required.")

    member: Member = user["member"]
    uid = user["id"]
    key = f"mutiny_credits:{uid}"
    row = await db.get(Setting, key)
    claims = list((row.value or {}).get("claims", [])) if row else []
    claim = {
        "id": secrets.token_hex(8),
        "task_key": data.task_key,
        "task_label": task["label"],
        "credits": credits,
        "reference": ref,
        "submitting_as": (data.submitting_as or member.display_name or member.username or "Staff").strip(),
        "steam_id64": (data.steam_id64 or member.steam_id64 or "").strip() or None,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    claims.append(claim)
    # Keep last 200 claims per staff member so the JSON stays compact
    claims = claims[-200:]
    if row is None:
        db.add(Setting(key=key, value={"claims": claims}))
    else:
        row.value = {"claims": claims}
    await db.commit()
    return await build_mutiny_sit_credits_payload(user, db)

@app.delete("/api/mutiny/sit-credits/{claim_id}")
@limiter.limit("30/minute")
async def delete_mutiny_sit_credit(
    request: Request,
    claim_id: str,
    user: dict = Depends(mutiny_staff_user),
    db: AsyncSession = Depends(get_session),
):
    uid = user["id"]
    key = f"mutiny_credits:{uid}"
    row = await db.get(Setting, key)
    if row and row.value:
        claims = [c for c in row.value.get("claims", []) if c.get("id") != claim_id]
        row.value = {"claims": claims}
        await db.commit()
    return await build_mutiny_sit_credits_payload(user, db)


class MutinyEntryLog(BaseModel):
    page: str = Field(default="/mutiny", max_length=120)


class MutinyCommandCopyLog(BaseModel):
    command: str = Field(min_length=1, max_length=2000)
    label: str = Field(default="Command", max_length=200)
    context: dict | None = None


@app.post("/api/mutiny/log-entry")
@limiter.limit("10/minute")
async def log_mutiny_staff_entry(
    request: Request,
    data: MutinyEntryLog,
    user: dict = Depends(mutiny_staff_user),
    db: AsyncSession = Depends(get_session),
):
    member: Member = user["member"]
    uid = member.discord_id
    now = datetime.now(timezone.utc)
    # Avoid duplicate log embeds within 60 seconds (e.g. React StrictMode double mount or quick tab reload)
    recent = await db.scalar(
        select(AuditLog)
        .where(
            AuditLog.action == "mutiny_staff_entry",
            AuditLog.actor_id == uid,
            AuditLog.created_at >= now - timedelta(seconds=60),
        )
        .limit(1)
    )
    if recent:
        return {"ok": True, "dedup": True}

    mutiny_role = user.get("mutiny_role") or {}
    held_role_ids = [
        str(rid)
        for rid in (member.discord_roles or [])
        if str(rid).isdigit() and int(rid) in MUTINY_STAFF_ROLES
    ]
    steam_name = None
    steam_profile = None
    if member.steam_id64:
        steam_profile = f"https://steamcommunity.com/profiles/{member.steam_id64}"
        try:
            s_info = await resolve_steam(member.steam_id64)
            steam_name = s_info.get("persona_name")
            steam_profile = s_info.get("profile_url") or steam_profile
        except Exception:
            pass

    payload = {
        "discord_id": str(uid),
        "username": member.username,
        "display_name": member.display_name,
        "avatar_url": member.avatar_url,
        "rank_name": mutiny_role.get("name") or "Mutiny Staff",
        "rank_level": mutiny_role.get("level") or 1,
        "can_ban": bool(mutiny_role.get("can_ban")),
        "can_train": bool(mutiny_role.get("can_train")),
        "mutiny_role_ids": held_role_ids,
        "steam_id64": member.steam_id64,
        "steam_name": steam_name,
        "steam_profile_url": steam_profile,
        "game_name": member.game_name,
        "page": data.page or "/mutiny",
    }
    await add_audit(
        db,
        "mutiny_staff_entry",
        uid,
        uid,
        new=payload,
        reason=f"{member.display_name} entered {data.page or '/mutiny'}",
    )
    await db.commit()
    return {"ok": True}


@app.post("/api/mutiny/log-command-copy")
@limiter.limit("60/minute")
async def log_mutiny_command_copy(
    request: Request,
    data: MutinyCommandCopyLog,
    user: dict = Depends(mutiny_staff_user),
    db: AsyncSession = Depends(get_session),
):
    member: Member = user["member"]
    uid = member.discord_id
    mutiny_role = user.get("mutiny_role") or {}
    cmd = data.command.strip()
    lbl = (data.label or "Command").strip()
    payload = {
        "discord_id": str(uid),
        "username": member.username,
        "display_name": member.display_name,
        "rank_name": mutiny_role.get("name") or "Mutiny Staff",
        "steam_id64": member.steam_id64,
        "command": cmd,
        "label": lbl,
        "context": data.context or {},
    }
    await add_audit(
        db,
        "mutiny_command_copied",
        uid,
        None,
        new=payload,
        reason=f"{lbl}: {cmd[:140]}",
    )
    await db.commit()
    return {"ok": True}


# ---------------------------------------------------------------------------
# Discord Ticket System — Admin Settings & Transcripts
# ---------------------------------------------------------------------------
class PostTicketPanelRequest(BaseModel):
    channel_id: str | None = None


@app.get("/api/ticket-settings")
async def get_discord_ticket_settings(
    user: dict = Depends(require("admin")),
    db: AsyncSession = Depends(get_session),
):
    stored = await setting_value(db, "discord_ticket_settings")
    resolved = resolve_ticket_settings(stored)
    guild_channels = await setting_value(db, "guild_text_channels")
    guild_categories = await setting_value(db, "guild_categories")
    role_rows = (await db.scalars(select(DiscordRole).order_by(DiscordRole.position.desc()))).all()
    roles = [
        {"id": str(r.discord_role_id), "name": r.name, "color": r.color, "position": r.position}
        for r in role_rows
    ]
    return {
        "settings": resolved,
        "defaults": DEFAULT_TICKET_SETTINGS,
        "all_priorities": ALL_PRIORITIES,
        "all_close_delays": list(CLOSE_DELAY_MAP.values()),
        "channels": guild_channels.get("channels", []),
        "categories": guild_categories.get("categories", []),
        "roles": roles,
    }


@app.put("/api/ticket-settings")
async def update_discord_ticket_settings(
    data: dict,
    user: dict = Depends(require("admin")),
    db: AsyncSession = Depends(get_session),
):
    try:
        validated = validate_ticket_settings(data)
    except ValueError as exc:
        raise HTTPException(422, str(exc))
    row = await db.get(Setting, "discord_ticket_settings")
    old = resolve_ticket_settings(row.value if row else None)
    if old.get("panel_message_id") and "panel_message_id" not in validated:
        validated["panel_message_id"] = old["panel_message_id"]
    if row is None:
        db.add(Setting(key="discord_ticket_settings", value=validated))
    else:
        row.value = validated
    await add_audit(
        db,
        "ticket_settings_updated",
        user["id"],
        None,
        old={"panel_channel_id": old.get("panel_channel_id"), "types_count": len(old.get("ticket_types") or [])},
        new={"panel_channel_id": validated.get("panel_channel_id"), "types_count": len(validated.get("ticket_types") or [])},
        reason="Updated Discord Ticket System settings",
    )
    await db.commit()
    return {"ok": True, "settings": validated}


@app.post("/api/ticket-settings/post-panel")
async def post_discord_ticket_panel(
    data: PostTicketPanelRequest | None = None,
    user: dict = Depends(require("admin")),
    db: AsyncSession = Depends(get_session),
):
    stored = await setting_value(db, "discord_ticket_settings")
    resolved = resolve_ticket_settings(stored)
    channel_id = (data.channel_id if data and data.channel_id else resolved.get("panel_channel_id")) or ""
    channel_id = str(channel_id).strip()
    if not is_valid_snowflake(channel_id):
        raise HTTPException(422, "Panel channel ID must be a valid 15-21 digit Discord channel ID.")
    action = ManagedAction(
        action="ticket_post_panel",
        actor_id=user["id"],
        target_id=None,
        payload={"channel_id": channel_id},
    )
    db.add(action)
    await add_audit(
        db,
        "ticket_post_panel",
        user["id"],
        None,
        new={"channel_id": channel_id},
        reason=f"Queued Discord ticket panel post to channel {channel_id}",
    )
    await db.commit()
    return {"queued": True, "action_id": action.id, "channel_id": channel_id}


@app.get("/api/discord-tickets/transcripts")
async def list_discord_ticket_transcripts(
    q: str | None = None,
    ticket_id: str | None = None,
    creator: str | None = None,
    type_key: str | None = None,
    priority: str | None = None,
    status: str | None = None,
    page: int = 1,
    page_size: int = 20,
    user: dict = Depends(require("admin")),
    db: AsyncSession = Depends(get_session),
):
    page = max(1, int(page))
    page_size = max(1, min(100, int(page_size)))

    rows = (await db.scalars(select(DiscordTicket).order_by(DiscordTicket.created_at.desc(), DiscordTicket.id.desc()))).all()
    stored_cfg = await setting_value(db, "discord_ticket_settings")
    resolved_cfg = resolve_ticket_settings(stored_cfg)

    total_tickets = len(rows)
    open_count = sum(1 for r in rows if r.status == "open")
    close_pending_count = sum(1 for r in rows if r.status == "close_pending")
    closed_count = sum(1 for r in rows if r.status == "closed")
    archived_count = sum(1 for r in rows if r.transcript_saved)

    filtered = list(rows)
    if status and status != "all":
        filtered = [r for r in filtered if r.status == status]
    if type_key and type_key != "all":
        filtered = [r for r in filtered if r.type_key == type_key]
    if priority and priority != "all":
        filtered = [r for r in filtered if r.priority.lower() == priority.lower()]
    if ticket_id and ticket_id.strip():
        needle_id = ticket_id.strip().lower().lstrip("#")
        filtered = [
            r
            for r in filtered
            if needle_id in str(r.ticket_number).lower()
            or needle_id in (r.ticket_code or "").lower()
            or needle_id == str(r.id)
        ]
    if creator and creator.strip():
        needle_creator = creator.strip().lower()
        filtered = [
            r
            for r in filtered
            if needle_creator in str(r.creator_id).lower() or needle_creator in (r.creator_name or "").lower()
        ]
    if q and q.strip():
        needle = q.strip().lower()
        matched_rows = []
        for r in filtered:
            haystack_parts = [
                str(r.id),
                str(r.ticket_number),
                r.ticket_code or "",
                r.type_name or "",
                r.type_key or "",
                str(r.creator_id),
                r.creator_name or "",
                str(r.claimed_by_id or ""),
                r.claimed_by_name or "",
                r.priority or "",
                r.close_reason or "",
            ]
            if any(needle in part.lower() for part in haystack_parts):
                matched_rows.append(r)
                continue
            # Also search message content and private staff notes (visible to website admins)
            msg_hit = any(
                needle in str(m.get("content") or "").lower() or needle in str(m.get("author_name") or "").lower()
                for m in (r.messages or [])
            )
            notes_hit = any(
                needle in str(m.get("content") or "").lower() or needle in str(m.get("author_name") or "").lower()
                for m in (r.staff_notes_messages or [])
            )
            if msg_hit or notes_hit:
                matched_rows.append(r)
        filtered = matched_rows

    total_filtered = len(filtered)
    total_pages = max(1, (total_filtered + page_size - 1) // page_size)
    if page > total_pages:
        page = total_pages
    start = (page - 1) * page_size
    page_items = [serialize_ticket_summary(r) for r in filtered[start : start + page_size]]

    return {
        "items": page_items,
        "total": total_filtered,
        "page": page,
        "page_size": page_size,
        "total_pages": total_pages,
        "stats": {
            "total_tickets": total_tickets,
            "open_count": open_count,
            "close_pending_count": close_pending_count,
            "closed_count": closed_count,
            "archived_transcripts_count": archived_count,
        },
        "ticket_types": resolved_cfg.get("ticket_types", []),
    }


@app.get("/api/discord-tickets/transcripts/{ticket_identifier}")
async def get_discord_ticket_transcript_detail(
    ticket_identifier: str,
    msg_search: str | None = None,
    msg_page: int = 1,
    msg_page_size: int = 50,
    user: dict = Depends(require("admin")),
    db: AsyncSession = Depends(get_session),
):
    ident = ticket_identifier.strip()
    row = None
    if ident.isdigit():
        row = await db.get(DiscordTicket, int(ident))
        if row is None:
            row = await db.scalar(select(DiscordTicket).where(DiscordTicket.ticket_number == int(ident)))
    if row is None:
        row = await db.scalar(select(DiscordTicket).where(func.lower(DiscordTicket.ticket_code) == ident.lower()))
    if row is None:
        raise HTTPException(404, "Ticket transcript not found")

    detail = serialize_ticket_detail(row)
    all_messages = list(detail.get("messages") or [])
    if msg_search and msg_search.strip():
        needle = msg_search.strip().lower()
        filtered_messages = [
            m
            for m in all_messages
            if needle in str(m.get("content") or "").lower()
            or needle in str(m.get("author_name") or "").lower()
            or needle in str(m.get("author_display_name") or "").lower()
            or any(needle in str(att.get("filename") or "").lower() for att in (m.get("attachments") or []))
        ]
    else:
        filtered_messages = all_messages

    msg_page = max(1, int(msg_page))
    msg_page_size = max(1, min(200, int(msg_page_size)))
    total_msgs = len(filtered_messages)
    total_msg_pages = max(1, (total_msgs + msg_page_size - 1) // msg_page_size)
    if msg_page > total_msg_pages:
        msg_page = total_msg_pages
    m_start = (msg_page - 1) * msg_page_size
    detail["paginated_messages"] = {
        "items": filtered_messages[m_start : m_start + msg_page_size],
        "total": total_msgs,
        "page": msg_page,
        "page_size": msg_page_size,
        "total_pages": total_msg_pages,
    }
    return detail


# =============================================================================
# BASE CHECKLISTS SYSTEM
# =============================================================================

BASE_CHECK_IMAGE_MAX_BYTES = 5 * 1024 * 1024  # 5 MB


class BaseCheckItemUpdate(BaseModel):
    id: str
    status: Literal["compliant", "issue", "pending"]
    note: str | None = Field(default=None, max_length=1000)
    needs_fixing: bool | None = None


class BaseCheckCreate(BaseModel):
    base_type: Literal["normal", "megabase"]
    owner_name: str | None = Field(default=None, max_length=120)
    steam_id64: str | None = Field(default=None, pattern=r"^\d{17}$")
    reset_period: str | None = Field(default=None, max_length=50)
    notes: str | None = Field(default=None, max_length=5000)


class BaseCheckUpdate(BaseModel):
    owner_name: str | None = Field(default=None, max_length=120)
    steam_id64: str | None = Field(default=None, pattern=r"^\d{17}$")
    reset_period: str | None = Field(default=None, max_length=50)
    notes: str | None = Field(default=None, max_length=5000)
    status: Literal["in_progress", "issues_found", "awaiting_recheck", "passed"] | None = None
    items: list[BaseCheckItemUpdate] | None = None


class BaseCheckRecheck(BaseModel):
    notes: str | None = Field(default=None, max_length=2000)
    status: Literal["in_progress", "issues_found", "awaiting_recheck", "passed"] | None = None
    items: list[BaseCheckItemUpdate] | None = None


def serialize_base_check_summary(row: BaseCheck, image_count: int = 0) -> dict[str, Any]:
    items = list(row.items or [])
    summary = summarize_items(items)
    cycle_start, cycle_end = get_daily_restart_window()
    active = is_active_reset(row.created_at)
    return {
        "id": row.id,
        "base_type": row.base_type,
        "owner_name": row.owner_name,
        "steam_id64": row.steam_id64,
        "reset_period": row.reset_period,
        "status": row.status,
        "notes": row.notes,
        "total_items": summary["total"],
        "compliant_count": summary["compliant"],
        "issues_count": summary["issues_count"],
        "pending_count": summary["pending_count"],
        "outstanding_issues": summary["outstanding_issues"],
        "image_count": image_count,
        "is_active_reset": active,
        "reset_cycle_start": cycle_start.isoformat(),
        "reset_cycle_end": cycle_end.isoformat(),
        "created_by_id": row.created_by_id,
        "created_by_name": row.created_by_name,
        "last_checked_by_id": row.last_checked_by_id,
        "last_checked_by_name": row.last_checked_by_name,
        "last_checked_at": row.last_checked_at.isoformat() if row.last_checked_at else None,
        "created_at": row.created_at.isoformat() if row.created_at else None,
        "updated_at": row.updated_at.isoformat() if row.updated_at else None,
    }


def serialize_base_check_detail(row: BaseCheck, images: list[BaseCheckImage]) -> dict[str, Any]:
    summary = serialize_base_check_summary(row, len(images))
    summary["items"] = list(row.items or [])
    summary["recheck_history"] = list(row.recheck_history or [])
    summary["images"] = [
        {
            "id": img.id,
            "filename": img.filename,
            "image_type": img.image_type,
            "byte_size": img.byte_size,
            "created_by_id": img.created_by_id,
            "created_by_name": img.created_by_name,
            "created_at": img.created_at.isoformat() if img.created_at else None,
        }
        for img in images
    ]
    return summary


@app.get("/api/base-checks/rules")
async def get_base_checklist_rules(user: dict = Depends(any_staff_user)):
    """Retrieve official rule templates for Normal Base and Megabase."""
    return {
        "normal": NORMAL_BASE_RULES,
        "megabase": MEGABASE_RULES,
    }


@app.get("/api/base-checks")
async def list_base_checks(
    search: str | None = None,
    status: str | None = None,
    base_type: str | None = None,
    reset_period: str | None = None,
    period_mode: str | None = None,  # 'active' | 'past' | 'all'
    page: int = 1,
    page_size: int = 50,
    user: dict = Depends(any_staff_user),
    db: AsyncSession = Depends(get_session),
):
    cycle_start, cycle_end = get_daily_restart_window()
    query = select(BaseCheck)
    if period_mode == "active":
        query = query.where(BaseCheck.created_at >= cycle_start)
    elif period_mode == "past":
        query = query.where(BaseCheck.created_at < cycle_start)
    if status and status.strip() and status != "all":
        query = query.where(BaseCheck.status == status.strip())
    if base_type and base_type.strip() and base_type != "all":
        query = query.where(BaseCheck.base_type == base_type.strip())
    if reset_period and reset_period.strip() and reset_period != "all":
        query = query.where(BaseCheck.reset_period == reset_period.strip())
    if search and search.strip():
        term = f"%{search.strip().lower()}%"
        query = query.where(
            or_(
                func.lower(func.coalesce(BaseCheck.owner_name, "")).like(term),
                func.lower(func.coalesce(BaseCheck.steam_id64, "")).like(term),
                func.lower(BaseCheck.created_by_name).like(term),
                func.lower(func.coalesce(BaseCheck.notes, "")).like(term),
            )
        )

    all_rows = (await db.scalars(select(BaseCheck))).all()
    active_count = sum(1 for r in all_rows if is_active_reset(r.created_at))
    past_count = len(all_rows) - active_count
    stats = {
        "total": len(all_rows),
        "active_count": active_count,
        "past_count": past_count,
        "in_progress": sum(1 for r in all_rows if r.status == "in_progress"),
        "issues_found": sum(1 for r in all_rows if r.status == "issues_found"),
        "awaiting_recheck": sum(1 for r in all_rows if r.status == "awaiting_recheck"),
        "passed": sum(1 for r in all_rows if r.status == "passed"),
        "reset_cycle_start": cycle_start.isoformat(),
        "reset_cycle_end": cycle_end.isoformat(),
    }

    matching = (await db.scalars(query.order_by(BaseCheck.created_at.desc()))).all()
    total_matching = len(matching)
    page = max(1, page)
    page_size = max(1, min(200, page_size))
    start = (page - 1) * page_size
    sliced = matching[start : start + page_size]

    # Pre-fetch image counts
    check_ids = [r.id for r in sliced]
    image_counts: dict[int, int] = {}
    if check_ids:
        counts = (
            await db.execute(
                select(BaseCheckImage.check_id, func.count(BaseCheckImage.id))
                .where(BaseCheckImage.check_id.in_(check_ids))
                .group_by(BaseCheckImage.check_id)
            )
        ).all()
        for cid, count in counts:
            image_counts[cid] = count

    return {
        "checks": [serialize_base_check_summary(r, image_counts.get(r.id, 0)) for r in sliced],
        "stats": stats,
        "total": total_matching,
        "page": page,
        "page_size": page_size,
    }


@app.post("/api/base-checks")
async def create_base_check(
    data: BaseCheckCreate,
    user: dict = Depends(any_staff_user),
    db: AsyncSession = Depends(get_session),
):
    member = await db.get(Member, user["id"])
    creator_name = user.get("display_name") or (member.display_name if member else (user.get("username") or str(user["id"])))
    initial_items = generate_initial_items(data.base_type)
    now = datetime.now(timezone.utc)

    check = BaseCheck(
        base_type=data.base_type,
        owner_name=data.owner_name.strip() if data.owner_name and data.owner_name.strip() else None,
        steam_id64=data.steam_id64.strip() if data.steam_id64 and data.steam_id64.strip() else None,
        reset_period=data.reset_period.strip() if data.reset_period and data.reset_period.strip() else None,
        status="in_progress",
        notes=data.notes.strip() if data.notes and data.notes.strip() else None,
        items=initial_items,
        recheck_history=[
            {
                "timestamp": now.isoformat(),
                "action": "created",
                "staff_id": user["id"],
                "staff_name": creator_name,
                "notes": data.notes.strip() if data.notes and data.notes.strip() else "Base check created",
            }
        ],
        created_by_id=user["id"],
        created_by_name=creator_name,
        last_checked_by_id=user["id"],
        last_checked_by_name=creator_name,
        last_checked_at=now,
    )
    db.add(check)
    await db.commit()
    await db.refresh(check)
    return serialize_base_check_detail(check, [])


@app.get("/api/base-checks/{check_id}")
async def get_base_check(
    check_id: int,
    user: dict = Depends(any_staff_user),
    db: AsyncSession = Depends(get_session),
):
    check = await db.get(BaseCheck, check_id)
    if not check:
        raise HTTPException(404, "Base check not found")
    images = (
        await db.scalars(
            select(BaseCheckImage)
            .where(BaseCheckImage.check_id == check_id)
            .order_by(BaseCheckImage.created_at.asc())
        )
    ).all()
    return serialize_base_check_detail(check, list(images))


@app.put("/api/base-checks/{check_id}")
async def update_base_check(
    check_id: int,
    data: BaseCheckUpdate,
    user: dict = Depends(any_staff_user),
    db: AsyncSession = Depends(get_session),
):
    check = await db.get(BaseCheck, check_id)
    if not check:
        raise HTTPException(404, "Base check not found")

    member = await db.get(Member, user["id"])
    staff_name = user.get("display_name") or (member.display_name if member else (user.get("username") or str(user["id"])))
    now = datetime.now(timezone.utc)
    old_status = check.status

    if data.owner_name is not None:
        check.owner_name = data.owner_name.strip() or None
    if data.steam_id64 is not None:
        check.steam_id64 = data.steam_id64.strip() or None
    if data.reset_period is not None:
        check.reset_period = data.reset_period.strip() or None
    if data.notes is not None:
        check.notes = data.notes.strip() or None

    items = list(check.items or [])
    if data.items is not None:
        updates_by_id = {it.id: it for it in data.items}
        new_items = []
        for item in items:
            iid = item.get("id")
            item_copy = dict(item)
            if iid in updates_by_id:
                u = updates_by_id[iid]
                old_item_status = item.get("status")
                item_copy["status"] = u.status
                item_copy["note"] = (u.note or "").strip()
                item_copy["needs_fixing"] = True if u.status == "issue" else (False if u.status == "compliant" else bool(u.needs_fixing))
                if u.status == "compliant" and old_item_status != "compliant":
                    item_copy["verified_at"] = now.isoformat()
                    item_copy["verified_by"] = staff_name
                elif u.status == "issue":
                    item_copy["verified_at"] = now.isoformat()
                    item_copy["verified_by"] = staff_name
                elif u.status == "pending":
                    item_copy["verified_at"] = None
                    item_copy["verified_by"] = None
            new_items.append(item_copy)
        check.items = new_items
        flag_modified(check, "items")

    summary = summarize_items(check.items)

    target_status = data.status
    if target_status == "passed":
        if summary["issues_count"] > 0:
            raise HTTPException(400, "A base cannot be marked as Passed while rule issues remain unresolved.")
        if summary["compliant"] < summary["total"]:
            raise HTTPException(400, "A base cannot be marked as Passed while required rule items remain unverified.")
        check.status = "passed"
    elif target_status in ("in_progress", "issues_found", "awaiting_recheck"):
        check.status = target_status
    else:
        check.status = compute_derived_status(check.items, check.status)

    check.last_checked_by_id = user["id"]
    check.last_checked_by_name = staff_name
    check.last_checked_at = now

    check.recheck_history = [
        *(check.recheck_history or []),
        {
            "timestamp": now.isoformat(),
            "action": "updated",
            "staff_id": user["id"],
            "staff_name": staff_name,
            "status_before": old_status,
            "status_after": check.status,
            "notes": "Checklist updated",
            "summary": summary,
        },
    ]
    flag_modified(check, "recheck_history")

    await db.commit()
    await db.refresh(check)
    images = (
        await db.scalars(
            select(BaseCheckImage)
            .where(BaseCheckImage.check_id == check_id)
            .order_by(BaseCheckImage.created_at.asc())
        )
    ).all()
    return serialize_base_check_detail(check, list(images))


@app.post("/api/base-checks/{check_id}/recheck")
async def record_base_recheck(
    check_id: int,
    data: BaseCheckRecheck,
    user: dict = Depends(any_staff_user),
    db: AsyncSession = Depends(get_session),
):
    check = await db.get(BaseCheck, check_id)
    if not check:
        raise HTTPException(404, "Base check not found")

    member = await db.get(Member, user["id"])
    staff_name = user.get("display_name") or (member.display_name if member else (user.get("username") or str(user["id"])))
    now = datetime.now(timezone.utc)
    old_status = check.status

    items = list(check.items or [])
    if data.items is not None:
        updates_by_id = {it.id: it for it in data.items}
        new_items = []
        for item in items:
            iid = item.get("id")
            item_copy = dict(item)
            if iid in updates_by_id:
                u = updates_by_id[iid]
                old_item_status = item.get("status")
                item_copy["status"] = u.status
                item_copy["note"] = (u.note or "").strip()
                item_copy["needs_fixing"] = True if u.status == "issue" else (False if u.status == "compliant" else bool(u.needs_fixing))
                if u.status == "compliant" and old_item_status != "compliant":
                    item_copy["verified_at"] = now.isoformat()
                    item_copy["verified_by"] = staff_name
                elif u.status == "issue":
                    item_copy["verified_at"] = now.isoformat()
                    item_copy["verified_by"] = staff_name
                elif u.status == "pending":
                    item_copy["verified_at"] = None
                    item_copy["verified_by"] = None
            new_items.append(item_copy)
        check.items = new_items
        flag_modified(check, "items")

    summary = summarize_items(check.items)

    target_status = data.status
    if target_status == "passed":
        if summary["issues_count"] > 0:
            raise HTTPException(400, "A base cannot be marked as Passed while rule issues remain unresolved.")
        if summary["compliant"] < summary["total"]:
            raise HTTPException(400, "A base cannot be marked as Passed while required rule items remain unverified.")
        check.status = "passed"
    elif target_status in ("in_progress", "issues_found", "awaiting_recheck"):
        check.status = target_status
    else:
        check.status = compute_derived_status(check.items, check.status)

    check.last_checked_by_id = user["id"]
    check.last_checked_by_name = staff_name
    check.last_checked_at = now

    recheck_note = (data.notes or "").strip() or "Recheck performed"
    check.recheck_history = [
        *(check.recheck_history or []),
        {
            "timestamp": now.isoformat(),
            "action": "recheck",
            "staff_id": user["id"],
            "staff_name": staff_name,
            "status_before": old_status,
            "status_after": check.status,
            "notes": recheck_note,
            "summary": summary,
        },
    ]
    flag_modified(check, "recheck_history")

    await db.commit()
    await db.refresh(check)
    images = (
        await db.scalars(
            select(BaseCheckImage)
            .where(BaseCheckImage.check_id == check_id)
            .order_by(BaseCheckImage.created_at.asc())
        )
    ).all()
    return serialize_base_check_detail(check, list(images))


@app.post("/api/base-checks/{check_id}/images")
async def upload_base_check_image(
    check_id: int,
    file: UploadFile = File(...),
    user: dict = Depends(any_staff_user),
    db: AsyncSession = Depends(get_session),
):
    check = await db.get(BaseCheck, check_id)
    if not check:
        raise HTTPException(404, "Base check not found")

    data = await file.read(BASE_CHECK_IMAGE_MAX_BYTES + 1)
    if len(data) > BASE_CHECK_IMAGE_MAX_BYTES:
        raise HTTPException(413, "The screenshot must be 5 MB or smaller")
    kind = image_type(data)
    if not kind:
        raise HTTPException(415, "Upload a PNG, JPEG, WebP or GIF image")

    member = await db.get(Member, user["id"])
    staff_name = user.get("display_name") or (member.display_name if member else (user.get("username") or str(user["id"])))
    clean_filename = re.sub(r"[^\w\.\-]", "_", file.filename or "screenshot")[:120]

    img = BaseCheckImage(
        check_id=check_id,
        filename=clean_filename,
        image=data,
        image_type=kind,
        byte_size=len(data),
        created_by_id=user["id"],
        created_by_name=staff_name,
    )
    db.add(img)

    now = datetime.now(timezone.utc)
    check.recheck_history = [
        *(check.recheck_history or []),
        {
            "timestamp": now.isoformat(),
            "action": "image_added",
            "staff_id": user["id"],
            "staff_name": staff_name,
            "filename": clean_filename,
            "byte_size": len(data),
        },
    ]
    await db.commit()
    await db.refresh(img)

    return {
        "id": img.id,
        "filename": img.filename,
        "image_type": img.image_type,
        "byte_size": img.byte_size,
        "created_by_id": img.created_by_id,
        "created_by_name": img.created_by_name,
        "created_at": img.created_at.isoformat() if img.created_at else None,
    }


@app.get("/api/base-checks/{check_id}/images/{image_id}")
async def get_base_check_image(
    check_id: int,
    image_id: int,
    user: dict = Depends(any_staff_user),
    db: AsyncSession = Depends(get_session),
):
    img = await db.scalar(
        select(BaseCheckImage)
        .where(BaseCheckImage.id == image_id, BaseCheckImage.check_id == check_id)
        .options(undefer(BaseCheckImage.image))
    )
    if not img or not img.image:
        raise HTTPException(404, "Image not found")
    return Response(
        img.image,
        media_type=img.image_type,
        headers={
            "Cache-Control": "private, max-age=86400",
            "X-Content-Type-Options": "nosniff",
            "Content-Security-Policy": "default-src 'none'",
        },
    )


@app.delete("/api/base-checks/{check_id}/images/{image_id}")
async def delete_base_check_image(
    check_id: int,
    image_id: int,
    user: dict = Depends(any_staff_user),
    db: AsyncSession = Depends(get_session),
):
    check = await db.get(BaseCheck, check_id)
    if not check:
        raise HTTPException(404, "Base check not found")
    img = await db.get(BaseCheckImage, image_id)
    if not img or img.check_id != check_id:
        raise HTTPException(404, "Image not found")

    is_admin = bool("admin" in (user.get("permissions") or set()) or user.get("is_admin") or user.get("is_owner") or user.get("id") in OWNER_DISCORD_IDS)
    if not is_admin and img.created_by_id != user["id"] and check.created_by_id != user["id"]:
        raise HTTPException(403, "You can only delete images you uploaded")

    member = await db.get(Member, user["id"])
    staff_name = user.get("display_name") or (member.display_name if member else (user.get("username") or str(user["id"])))
    filename = img.filename
    await db.delete(img)

    now = datetime.now(timezone.utc)
    check.recheck_history = [
        *(check.recheck_history or []),
        {
            "timestamp": now.isoformat(),
            "action": "image_deleted",
            "staff_id": user["id"],
            "staff_name": staff_name,
            "filename": filename,
        },
    ]
    await db.commit()
    return {"ok": True}


@app.delete("/api/base-checks/{check_id}")
async def delete_base_check(
    check_id: int,
    user: dict = Depends(any_staff_user),
    db: AsyncSession = Depends(get_session),
):
    check = await db.get(BaseCheck, check_id)
    if not check:
        raise HTTPException(404, "Base check not found")

    is_admin = bool("admin" in (user.get("permissions") or set()) or user.get("is_admin") or user.get("is_owner") or user.get("id") in OWNER_DISCORD_IDS)
    if not is_admin and check.created_by_id != user["id"]:
        raise HTTPException(403, "Only the creator or an administrator can delete a base check")

    await db.execute(delete(BaseCheckImage).where(BaseCheckImage.check_id == check_id))
    await db.delete(check)
    await db.commit()
    return {"ok": True}


# ---------------------------------------------------------------------------
# Mutiny DarkRP — Permanent Player Database & Staff Tools
# ---------------------------------------------------------------------------

class PlayerUpdateSchema(BaseModel):
    is_watchlisted: bool | None = None
    notes: str | None = None
    steam_id64: str | None = None
    watchlist_reason: str | None = None
    watchlist_priority: str | None = None


class PlayerDbAccessUpdate(BaseModel):
    allow_all_staff: bool | None = None
    allow_all_mutiny_staff: bool | None = None
    add_discord_id: str | None = None
    add_steam_id: str | None = None
    remove_discord_id: str | None = None
    remove_steam_id: str | None = None


class PlayerRelationshipCreateSchema(BaseModel):
    player_a_id: int
    player_b_id: int
    relationship_type: str = "alias"
    confidence_score: int = 50
    evidence_notes: str | None = None


class PlayerRelationshipReviewSchema(BaseModel):
    status: str  # 'confirmed' | 'rejected' | 'proposed'
    evidence_notes: str | None = None


def serialize_player_summary(p: Player) -> dict[str, Any]:
    return {
        "id": p.id,
        "name": p.name,
        "normalized_name": p.normalized_name,
        "first_seen_at": p.first_seen_at.isoformat() if p.first_seen_at else None,
        "last_seen_at": p.last_seen_at.isoformat() if p.last_seen_at else None,
        "join_count": p.join_count,
        "leave_count": p.leave_count,
        "timeout_count": p.timeout_count,
        "kill_count": p.kill_count,
        "death_count": p.death_count,
        "suicide_count": p.suicide_count,
        "job_change_count": p.job_change_count,
        "last_job": p.last_job,
        "last_session_status": p.last_session_status,
        "is_watchlisted": p.is_watchlisted,
        "notes": p.notes,
        "steam_id64": p.steam_id64,
        "created_at": p.created_at.isoformat() if p.created_at else None,
        "updated_at": p.updated_at.isoformat() if p.updated_at else None,
    }


def serialize_player_event(e: PlayerEvent) -> dict[str, Any]:
    return {
        "id": e.id,
        "player_id": e.player_id,
        "event_type": e.event_type,
        "player_name": e.player_name,
        "target_name": e.target_name,
        "weapon": e.weapon,
        "details": e.details or {},
        "raw_line": e.raw_line,
        "fingerprint": e.fingerprint,
        "event_timestamp": e.event_timestamp.isoformat() if e.event_timestamp else None,
        "reporter_id": e.reporter_id,
        "created_at": e.created_at.isoformat() if e.created_at else None,
    }


class PlayerMergeSchema(BaseModel):
    source_player_id: int
    target_player_id: int
    reason: str = "Duplicate player merge"


class ClusterAutoMergeSchema(BaseModel):
    target_player_id: int
    source_player_ids: list[int]
    reason: str = "Staff cluster merge"


def extract_core_name(name: str) -> str:
    """
    Extracts the core name fragment/phrase by stripping tags, brackets, and decoration.
    E.g. '[P.O] Marcus | Mutiny' -> 'marcus'
         'xX_Shadow_Xx' -> 'shadow'
         'TTVRecord_00022' -> 'ttvrecord'
         '(AFK) Bob' -> 'bob'
    """
    if not name:
        return ""
    clean = clean_player_name(name)
    s = re.sub(r"\[.*?\]|\(.*?\)|<.*?>|\{.*?\}", "", clean)
    s = re.sub(r"(\s*\|\s*.*$|\s*-\s*.*$)", "", s)
    s = re.sub(r"^([xX_.~#@!*&^%$+=<>/-]+)", "", s)
    s = re.sub(r"([xX_.~#@!*&^%$+=<>/-]+)$", "", s)
    s = re.sub(r"[_ -]\d+$", "", s)
    s = s.strip().lower()
    return s if len(s) >= 3 else clean.strip().lower()


async def merge_two_players(
    db: AsyncSession,
    target_player: Player,
    source_player: Player,
    actor_id: int | None = None,
    actor_name: str | None = None,
    reason: str = "Duplicate player merge",
) -> dict[str, Any]:
    if target_player.id == source_player.id:
        raise ValueError("Cannot merge a player into itself")

    now = datetime.now(timezone.utc)

    # 1. Re-point player_events
    await db.execute(
        update(PlayerEvent)
        .where(PlayerEvent.player_id == source_player.id)
        .values(player_id=target_player.id)
    )

    # 2. Re-point player_name_history
    await db.execute(
        update(PlayerNameHistory)
        .where(PlayerNameHistory.player_id == source_player.id)
        .values(player_id=target_player.id)
    )

    merge_hist = PlayerNameHistory(
        player_id=target_player.id,
        old_name=source_player.name,
        new_name=target_player.name,
        change_type="merged_duplicate",
        confidence="staff_confirmed" if actor_name else "steam_match_merge",
        raw_line=f"Merged duplicate profile '{source_player.name}' (ID {source_player.id}) into '{target_player.name}' (ID {target_player.id}). Reason: {reason}",
        recorded_at=now,
    )
    db.add(merge_hist)

    # 3. Handle player_relationships
    await db.execute(
        delete(PlayerRelationship).where(
            or_(
                (PlayerRelationship.player_a_id == source_player.id) & (PlayerRelationship.player_b_id == target_player.id),
                (PlayerRelationship.player_a_id == target_player.id) & (PlayerRelationship.player_b_id == source_player.id),
            )
        )
    )

    existing_rels = (await db.scalars(
        select(PlayerRelationship).where(
            or_(
                PlayerRelationship.player_a_id == target_player.id,
                PlayerRelationship.player_b_id == target_player.id,
            )
        )
    )).all()
    target_rel_partners = set()
    for r in existing_rels:
        partner = r.player_b_id if r.player_a_id == target_player.id else r.player_a_id
        target_rel_partners.add(partner)

    source_rels_a = (await db.scalars(
        select(PlayerRelationship).where(PlayerRelationship.player_a_id == source_player.id)
    )).all()
    for r in source_rels_a:
        if r.player_b_id in target_rel_partners:
            await db.delete(r)
        else:
            r.player_a_id = target_player.id
            target_rel_partners.add(r.player_b_id)

    source_rels_b = (await db.scalars(
        select(PlayerRelationship).where(PlayerRelationship.player_b_id == source_player.id)
    )).all()
    for r in source_rels_b:
        if r.player_a_id in target_rel_partners:
            await db.delete(r)
        else:
            r.player_b_id = target_player.id
            target_rel_partners.add(r.player_a_id)

    # 4. Aggregate activity counters
    target_player.join_count += (source_player.join_count or 0)
    target_player.leave_count += (source_player.leave_count or 0)
    target_player.timeout_count += (source_player.timeout_count or 0)
    target_player.kill_count += (source_player.kill_count or 0)
    target_player.death_count += (source_player.death_count or 0)
    target_player.suicide_count += (source_player.suicide_count or 0)
    target_player.job_change_count += (source_player.job_change_count or 0)

    if source_player.first_seen_at:
        s_first = source_player.first_seen_at if source_player.first_seen_at.tzinfo else source_player.first_seen_at.replace(tzinfo=timezone.utc)
        t_first = target_player.first_seen_at if (target_player.first_seen_at and target_player.first_seen_at.tzinfo) else (target_player.first_seen_at.replace(tzinfo=timezone.utc) if target_player.first_seen_at else None)
        if not t_first or s_first < t_first:
            target_player.first_seen_at = s_first

    if source_player.last_seen_at:
        s_last = source_player.last_seen_at if source_player.last_seen_at.tzinfo else source_player.last_seen_at.replace(tzinfo=timezone.utc)
        t_last = target_player.last_seen_at if (target_player.last_seen_at and target_player.last_seen_at.tzinfo) else (target_player.last_seen_at.replace(tzinfo=timezone.utc) if target_player.last_seen_at else None)
        if not t_last or s_last > t_last:
            target_player.last_seen_at = s_last
            if source_player.last_session_status and source_player.last_session_status != "unknown":
                target_player.last_session_status = source_player.last_session_status
            if source_player.last_job:
                target_player.last_job = source_player.last_job

    if source_player.is_watchlisted:
        target_player.is_watchlisted = True

    if source_player.notes:
        note_addition = f"[Merged from {source_player.name}]: {source_player.notes}"
        target_player.notes = f"{target_player.notes}\n{note_addition}" if target_player.notes else note_addition

    if not target_player.steam_id64 and source_player.steam_id64:
        target_player.steam_id64 = source_player.steam_id64

    target_player.updated_at = now

    audit_fp = hashlib.sha256(f"merge:{source_player.id}:{target_player.id}:{now.timestamp()}".encode()).hexdigest()
    audit_ev = PlayerEvent(
        player_id=target_player.id,
        event_type="staff_merge",
        player_name=target_player.name,
        target_name=source_player.name,
        weapon=None,
        details={
            "action": "merge_duplicate",
            "source_player_id": source_player.id,
            "source_player_name": source_player.name,
            "target_player_id": target_player.id,
            "target_player_name": target_player.name,
            "actor_id": actor_id,
            "actor_name": actor_name,
            "reason": reason,
        },
        raw_line=f"[STAFF MERGE] {actor_name or 'System'} merged duplicate player '{source_player.name}' (ID {source_player.id}) into '{target_player.name}' (ID {target_player.id}). Reason: {reason}",
        fingerprint=audit_fp,
        event_timestamp=now,
        reporter_id=actor_id,
        created_at=now,
    )
    db.add(audit_ev)

    await db.delete(source_player)
    await db.flush()

    return {
        "ok": True,
        "source_player_id": source_player.id,
        "source_player_name": source_player.name,
        "target_player_id": target_player.id,
        "target_player_name": target_player.name,
    }


@app.get("/api/player-db/overview")
async def get_player_db_overview(
    user: dict = Depends(player_db_user),
    db: AsyncSession = Depends(get_session),
):
    """Global overview statistics for the player database."""
    now = datetime.now(timezone.utc)
    cycle_start, _ = get_daily_restart_window(now)

    total_players = await db.scalar(select(func.count(Player.id))) or 0
    total_events = await db.scalar(select(func.count(PlayerEvent.id))) or 0
    name_changes = await db.scalar(select(func.count(PlayerNameHistory.id))) or 0
    watchlisted = await db.scalar(select(func.count(Player.id)).where(Player.is_watchlisted.is_(True))) or 0
    active_today = await db.scalar(select(func.count(Player.id)).where(Player.last_seen_at >= cycle_start)) or 0
    
    online_window = now - timedelta(minutes=15)
    online_now = await db.scalar(
        select(func.count(Player.id)).where(
            Player.last_session_status == "online",
            Player.last_seen_at >= online_window,
        )
    ) or 0

    total_kills = await db.scalar(select(func.sum(Player.kill_count))) or 0
    total_jobs = await db.scalar(select(func.sum(Player.job_change_count))) or 0

    collector_window = now - timedelta(seconds=90)
    active_collectors = await db.scalar(
        select(func.count(Member.discord_id)).where(
            Member.last_seen_at >= collector_window,
            Member.last_state == "connected",
        )
    ) or 0

    linked_players = await db.scalar(
        select(func.count(Player.id)).where(Player.steam_id64.is_not(None), Player.steam_id64 != "")
    ) or 0
    unlinked_players = max(total_players - linked_players, 0)

    return {
        "total_players": total_players,
        "total_events": total_events,
        "active_today": active_today,
        "name_changes_count": name_changes,
        "watchlisted_count": watchlisted,
        "online_now": online_now,
        "total_kills": int(total_kills),
        "total_job_changes": int(total_jobs),
        "active_collectors": active_collectors,
        "linked_players": linked_players,
        "unlinked_players": unlinked_players,
    }


@app.get("/api/player-db")
async def list_players(
    search: str | None = None,
    status: str | None = None,
    watchlisted: bool | None = None,
    linked: str | None = None,  # 'all' | 'linked' | 'unlinked'
    sort: str = "last_seen",
    direction: str = "desc",
    page: int = 1,
    page_size: int = 50,
    user: dict = Depends(player_db_user),
    db: AsyncSession = Depends(get_session),
):
    """List & search player records with optional filters for status, watchlist, and Steam link status."""
    page = max(page, 1)
    page_size = min(max(page_size, 1), 100)

    query = select(Player)

    if search and search.strip():
        term = f"%{search.strip().lower()}%"
        query = query.where(
            or_(
                Player.normalized_name.like(term),
                Player.name.ilike(term),
                Player.steam_id64.like(term),
                Player.last_job.ilike(term),
                Player.notes.ilike(term),
            )
        )

    if status and status.strip() and status != "all":
        query = query.where(Player.last_session_status == status.strip())

    if watchlisted is not None:
        query = query.where(Player.is_watchlisted.is_(watchlisted))

    if linked and linked.strip() and linked != "all":
        if linked.strip() == "linked":
            query = query.where(Player.steam_id64.is_not(None), Player.steam_id64 != "")
        elif linked.strip() == "unlinked":
            query = query.where(or_(Player.steam_id64.is_(None), Player.steam_id64 == ""))

    # Count matching
    count_q = select(func.count()).select_from(query.subquery())
    total = await db.scalar(count_q) or 0

    # Sorting
    sort_col = Player.last_seen_at
    if sort == "first_seen":
        sort_col = Player.first_seen_at
    elif sort == "kills":
        sort_col = Player.kill_count
    elif sort == "joins":
        sort_col = Player.join_count
    elif sort == "name":
        sort_col = Player.name

    if direction == "asc":
        query = query.order_by(sort_col.asc())
    else:
        query = query.order_by(sort_col.desc())

    query = query.offset((page - 1) * page_size).limit(page_size)
    rows = (await db.scalars(query)).all()

    return {
        "players": [serialize_player_summary(p) for p in rows],
        "total": total,
        "page": page,
        "page_size": page_size,
    }


@app.get("/api/player-db/search")
async def search_player_autocomplete(
    q: str = "",
    limit: int = 10,
    user: dict = Depends(player_db_user),
    db: AsyncSession = Depends(get_session),
):
    """Fast autocomplete endpoint for player name search."""
    clean = q.strip().lower()
    limit = min(max(limit, 1), 25)
    if not clean:
        rows = (await db.scalars(select(Player).order_by(Player.last_seen_at.desc()).limit(limit))).all()
    else:
        term = f"%{clean}%"
        rows = (
            await db.scalars(
                select(Player)
                .where(or_(Player.normalized_name.like(term), Player.name.ilike(term)))
                .order_by(Player.last_seen_at.desc())
                .limit(limit)
            )
        ).all()

    return [
        {
            "id": p.id,
            "name": p.name,
            "last_job": p.last_job,
            "first_seen_at": p.first_seen_at.isoformat() if p.first_seen_at else None,
            "last_seen_at": p.last_seen_at.isoformat() if p.last_seen_at else None,
            "join_count": p.join_count,
            "kill_count": p.kill_count,
            "death_count": p.death_count,
            "is_watchlisted": p.is_watchlisted,
            "last_session_status": p.last_session_status,
        }
        for p in rows
    ]


@app.get("/api/player-db/events/recent")
async def get_recent_player_events(
    event_type: str | None = None,
    search: str | None = None,
    limit: int = 50,
    user: dict = Depends(player_db_user),
    db: AsyncSession = Depends(get_session),
):
    """Global stream of recent player events across the entire server."""
    limit = min(max(limit, 1), 100)
    query = select(PlayerEvent)

    if event_type and event_type.strip() and event_type != "all":
        query = query.where(PlayerEvent.event_type == event_type.strip())

    if search and search.strip():
        term = f"%{search.strip().lower()}%"
        query = query.where(
            or_(
                func.lower(PlayerEvent.player_name).like(term),
                func.lower(PlayerEvent.target_name).like(term),
                PlayerEvent.raw_line.ilike(term),
            )
        )

    rows = (await db.scalars(query.order_by(PlayerEvent.event_timestamp.desc()).limit(limit))).all()
    return [serialize_player_event(e) for e in rows]


@app.get("/api/player-db/name-history")
async def list_all_name_history(
    search: str | None = None,
    page: int = 1,
    page_size: int = 50,
    user: dict = Depends(player_db_user),
    db: AsyncSession = Depends(get_session),
):
    """Global log of all observed RPName changes."""
    page = max(page, 1)
    page_size = min(max(page_size, 1), 100)

    query = select(PlayerNameHistory)
    if search and search.strip():
        term = f"%{search.strip().lower()}%"
        query = query.where(
            or_(
                func.lower(PlayerNameHistory.old_name).like(term),
                func.lower(PlayerNameHistory.new_name).like(term),
                PlayerNameHistory.raw_line.ilike(term),
            )
        )

    total = await db.scalar(select(func.count()).select_from(query.subquery())) or 0
    rows = (
        await db.scalars(
            query.order_by(PlayerNameHistory.recorded_at.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
    ).all()

    return {
        "history": [
            {
                "id": h.id,
                "player_id": h.player_id,
                "old_name": h.old_name,
                "new_name": h.new_name,
                "change_type": h.change_type,
                "confidence": h.confidence,
                "raw_line": h.raw_line,
                "recorded_at": h.recorded_at.isoformat() if h.recorded_at else None,
            }
            for h in rows
        ],
        "total": total,
        "page": page,
        "page_size": page_size,
    }


# ---------------------------------------------------------------------------
# Player Relationships & Identity Linking
# ---------------------------------------------------------------------------

@app.get("/api/player-db/relationships")
async def list_player_relationships(
    status: str | None = None,
    user: dict = Depends(player_db_user),
    db: AsyncSession = Depends(get_session),
):
    """List proposed, confirmed, or rejected player aliases / relationships."""
    query = select(PlayerRelationship)
    if status and status.strip() and status != "all":
        query = query.where(PlayerRelationship.status == status.strip())

    rows = (await db.scalars(query.order_by(PlayerRelationship.created_at.desc()))).all()
    results = []
    for r in rows:
        pa = await db.get(Player, r.player_a_id)
        pb = await db.get(Player, r.player_b_id)
        results.append({
            "id": r.id,
            "player_a_id": r.player_a_id,
            "player_a_name": pa.name if pa else "Unknown",
            "player_b_id": r.player_b_id,
            "player_b_name": pb.name if pb else "Unknown",
            "relationship_type": r.relationship_type,
            "status": r.status,
            "confidence_score": r.confidence_score,
            "evidence_notes": r.evidence_notes,
            "created_by_id": r.created_by_id,
            "created_by_name": r.created_by_name,
            "reviewed_by_id": r.reviewed_by_id,
            "reviewed_by_name": r.reviewed_by_name,
            "reviewed_at": r.reviewed_at.isoformat() if r.reviewed_at else None,
            "created_at": r.created_at.isoformat() if r.created_at else None,
        })
    return results


@app.post("/api/player-db/relationships")
async def create_player_relationship(
    data: PlayerRelationshipCreateSchema,
    user: dict = Depends(player_db_user),
    db: AsyncSession = Depends(get_session),
):
    """Propose an identity link / alias between two player records."""
    if data.player_a_id == data.player_b_id:
        raise HTTPException(400, "Cannot link a player to themselves")

    pa = await db.get(Player, data.player_a_id)
    pb = await db.get(Player, data.player_b_id)
    if not pa or not pb:
        raise HTTPException(404, "One or both players not found")

    member = await db.get(Member, user["id"])
    creator_name = member.display_name if member else (user.get("username") or str(user["id"]))

    rel = PlayerRelationship(
        player_a_id=data.player_a_id,
        player_b_id=data.player_b_id,
        relationship_type=data.relationship_type or "alias",
        status="proposed",
        confidence_score=max(1, min(100, data.confidence_score)),
        evidence_notes=data.evidence_notes.strip() if data.evidence_notes else None,
        created_by_id=user["id"],
        created_by_name=creator_name,
    )
    db.add(rel)
    await db.commit()
    await db.refresh(rel)
    return {"ok": True, "id": rel.id}


@app.patch("/api/player-db/relationships/{rel_id}")
async def review_player_relationship(
    rel_id: int,
    data: PlayerRelationshipReviewSchema,
    user: dict = Depends(player_db_user),
    db: AsyncSession = Depends(get_session),
):
    """Confirm or reject a proposed player identity link."""
    rel = await db.get(PlayerRelationship, rel_id)
    if not rel:
        raise HTTPException(404, "Relationship not found")

    if data.status not in ("confirmed", "rejected", "proposed"):
        raise HTTPException(400, "Invalid status. Must be confirmed, rejected, or proposed")

    member = await db.get(Member, user["id"])
    reviewer_name = member.display_name if member else (user.get("username") or str(user["id"]))

    rel.status = data.status
    rel.reviewed_by_id = user["id"]
    rel.reviewed_by_name = reviewer_name
    rel.reviewed_at = datetime.now(timezone.utc)
    if data.evidence_notes:
        rel.evidence_notes = (rel.evidence_notes or "") + f"\nReview Note: {data.evidence_notes}"

    await db.commit()
    return {"ok": True, "status": rel.status}


@app.delete("/api/player-db/relationships/{rel_id}")
async def delete_player_relationship(
    rel_id: int,
    user: dict = Depends(player_db_user),
    db: AsyncSession = Depends(get_session),
):
    """Delete a player relationship."""
    rel = await db.get(PlayerRelationship, rel_id)
    if not rel:
        raise HTTPException(404, "Relationship not found")
    await db.delete(rel)
    await db.commit()
    return {"ok": True}


# ---------------------------------------------------------------------------
# Historical Log Import & Collector Health
# ---------------------------------------------------------------------------

@app.post("/api/player-db/import")
@limiter.limit("10/minute")
async def import_historical_console_log(
    request: Request,
    file: UploadFile = File(...),
    user: dict = Depends(player_db_user),
    db: AsyncSession = Depends(get_session),
):
    """Upload and parse a historical Garry's Mod console log file."""
    content = await file.read()
    if len(content) > 25 * 1024 * 1024:
        raise HTTPException(413, "Log file exceeds 25 MB limit")

    try:
        text = content.decode("utf-8")
    except UnicodeDecodeError:
        text = content.decode("latin-1", errors="replace")

    raw_lines = text.splitlines()
    lines_total = len(raw_lines)
    lines_processed = 0
    events_created = 0
    players_created = 0
    duplicates_skipped = 0

    member = await db.get(Member, user["id"])
    importer_name = member.display_name if member else (user.get("username") or str(user["id"]))

    now = datetime.now(timezone.utc)
    # Estimate reasonable spacing across lines if importing historical file without timestamps
    file_start_time = now - timedelta(hours=min(24, max(1, lines_total // 200)))

    for idx, raw in enumerate(raw_lines):
        line = raw.strip()
        if not line:
            continue
        p_ev = parse_player_line(line)
        if not p_ev:
            continue

        lines_processed += 1
        progress_frac = idx / max(1, lines_total)
        event_time = file_start_time + timedelta(seconds=progress_frac * 86400)

        try:
            res = await ingest_player_event(db, p_ev, reporter_id=user["id"], at=event_time)
            if res.get("duplicate"):
                duplicates_skipped += 1
            elif res.get("saved"):
                events_created += 1
                if res.get("created_player"):
                    players_created += 1
        except Exception:
            continue

    import_log = ConsoleImportLog(
        filename=file.filename or "console.log",
        byte_size=len(content),
        lines_total=lines_total,
        lines_processed=lines_processed,
        events_created=events_created,
        players_created=players_created,
        players_updated=0,
        duplicates_skipped=duplicates_skipped,
        status="completed",
        imported_by_id=user["id"],
        imported_by_name=importer_name,
        created_at=now,
    )
    db.add(import_log)
    await db.commit()

    return {
        "ok": True,
        "import_id": import_log.id,
        "filename": import_log.filename,
        "lines_total": lines_total,
        "lines_processed": lines_processed,
        "events_created": events_created,
        "players_created": players_created,
        "duplicates_skipped": duplicates_skipped,
    }


@app.get("/api/player-db/collectors")
async def get_collector_health(
    user: dict = Depends(player_db_user),
    db: AsyncSession = Depends(get_session),
):
    """Status and health of all staff tray app console collectors."""
    now = datetime.now(timezone.utc)
    q = (
        select(Member)
        .where(or_(Member.console_token_hash.isnot(None), Member.last_seen_at.isnot(None)))
        .order_by(Member.last_seen_at.desc().nullslast())
    )
    members = (await db.scalars(q)).all()

    collectors = []
    for m in members:
        seen = m.last_seen_at
        if seen and seen.tzinfo is None:
            seen = seen.replace(tzinfo=timezone.utc)

        is_live = False
        if seen and (now - seen < timedelta(seconds=90)) and m.last_state == "connected":
            is_live = True

        ingest_seen = m.last_ingest_at
        if ingest_seen and ingest_seen.tzinfo is None:
            ingest_seen = ingest_seen.replace(tzinfo=timezone.utc)

        collectors.append({
            "discord_id": m.discord_id,
            "username": m.username,
            "display_name": m.display_name,
            "avatar_url": m.avatar_url,
            "game_name": m.game_name,
            "last_state": m.last_state,
            "gmod_running": m.gmod_running,
            "app_version": m.app_version,
            "last_seen_at": seen.isoformat() if seen else None,
            "last_ingest_at": ingest_seen.isoformat() if ingest_seen else None,
            "is_live": is_live,
        })

    return collectors


# ---------------------------------------------------------------------------
# Access Management (Owner Delegated Permissions)
# ---------------------------------------------------------------------------

@app.get("/api/player-db/access")
async def get_player_db_access(
    user: dict = Depends(player_db_user),
    db: AsyncSession = Depends(get_session),
):
    """View database access controls, authorized IDs, and autocomplete suggestions."""
    pdb_access = await setting_value(db, "player_db_access")
    allowed_dids = [str(x) for x in pdb_access.get("allowed_discord_ids", [])]
    allowed_sids = [str(x) for x in pdb_access.get("allowed_steam_ids", [])]

    # Resolve authorized members details
    authorized_users = []
    if allowed_dids:
        did_ints = [int(x) for x in allowed_dids if str(x).isdigit()]
        members = (await db.scalars(select(Member).where(Member.discord_id.in_(did_ints)))).all()
        for m in members:
            authorized_users.append({
                "discord_id": str(m.discord_id),
                "username": m.username,
                "display_name": m.display_name,
                "avatar_url": m.avatar_url,
                "steam_id64": m.steam_id64,
                "type": "discord",
            })
    for sid in allowed_sids:
        authorized_users.append({
            "steam_id64": str(sid),
            "type": "steam",
        })

    # Fetch staff & active members suggestions for autocomplete
    ranks = (await db.scalars(select(Rank).where(Rank.active.is_(True), Rank.staff_access.is_(True)))).all()
    staff_role_ids = [r.discord_role_id for r in ranks]
    candidates_q = (
        select(Member)
        .where(Member.left_at.is_(None))
        .order_by(Member.last_seen_at.desc().nullslast())
        .limit(100)
    )
    all_candidates = (await db.scalars(candidates_q)).all()
    candidate_list = []
    for c in all_candidates:
        c_roles = c.discord_roles or []
        is_staff = any(r in c_roles for r in staff_role_ids)
        candidate_list.append({
            "discord_id": str(c.discord_id),
            "username": c.username,
            "display_name": c.display_name,
            "avatar_url": c.avatar_url,
            "steam_id64": c.steam_id64,
            "is_staff": is_staff,
        })

    return {
        "is_owner": user.get("is_owner", False),
        "allow_all_staff": pdb_access.get("allow_all_staff", False),
        "allow_all_mutiny_staff": pdb_access.get("allow_all_mutiny_staff", False),
        "allowed_discord_ids": allowed_dids,
        "allowed_steam_ids": allowed_sids,
        "authorized_users": authorized_users,
        "candidates": candidate_list,
    }


@app.post("/api/player-db/access")
async def update_player_db_access(
    data: PlayerDbAccessUpdate,
    user: dict = Depends(player_db_user),
    db: AsyncSession = Depends(get_session),
):
    """Add/remove staff clearance by Discord ID, Steam ID, or toggle global staff access (Owner only)."""
    if not user.get("is_owner"):
        raise HTTPException(403, "Only the database owner can manage access permissions")

    pdb_access = await setting_value(db, "player_db_access")
    allowed_dids = set(str(x) for x in pdb_access.get("allowed_discord_ids", []))
    allowed_sids = set(str(x) for x in pdb_access.get("allowed_steam_ids", []))

    if data.allow_all_staff is not None:
        pdb_access["allow_all_staff"] = data.allow_all_staff
    if data.allow_all_mutiny_staff is not None:
        pdb_access["allow_all_mutiny_staff"] = data.allow_all_mutiny_staff

    if data.add_discord_id and data.add_discord_id.strip():
        did = data.add_discord_id.strip()
        if did.isdigit():
            allowed_dids.add(did)

    if data.remove_discord_id and data.remove_discord_id.strip():
        allowed_dids.discard(data.remove_discord_id.strip())

    if data.add_steam_id and data.add_steam_id.strip():
        sid = data.add_steam_id.strip()
        try:
            resolved = await resolve_steam(sid)
            allowed_sids.add(resolved["steam_id64"])
        except Exception:
            if re.match(r"^\d{17}$", sid):
                allowed_sids.add(sid)
            else:
                raise HTTPException(400, "Could not resolve Steam ID")

    if data.remove_steam_id and data.remove_steam_id.strip():
        allowed_sids.discard(data.remove_steam_id.strip())

    pdb_access["allowed_discord_ids"] = sorted(list(allowed_dids))
    pdb_access["allowed_steam_ids"] = sorted(list(allowed_sids))

    row = await db.get(Setting, "player_db_access")
    if row is None:
        db.add(Setting(key="player_db_access", value=pdb_access))
    else:
        row.value = pdb_access
    await db.commit()
    return {"ok": True, "access": pdb_access}


@app.delete("/api/player-db/access/{ident}")
async def delete_player_db_access_entry(
    ident: str,
    user: dict = Depends(player_db_user),
    db: AsyncSession = Depends(get_session),
):
    """Remove a Discord ID or Steam ID from the access list (Owner only)."""
    if not user.get("is_owner"):
        raise HTTPException(403, "Only the database owner can manage access permissions")
    pdb_access = await setting_value(db, "player_db_access")
    allowed_dids = set(str(x) for x in pdb_access.get("allowed_discord_ids", []))
    allowed_sids = set(str(x) for x in pdb_access.get("allowed_steam_ids", []))
    allowed_dids.discard(ident.strip())
    allowed_sids.discard(ident.strip())
    pdb_access["allowed_discord_ids"] = sorted(list(allowed_dids))
    pdb_access["allowed_steam_ids"] = sorted(list(allowed_sids))
    row = await db.get(Setting, "player_db_access")
    if row is not None:
        row.value = pdb_access
        await db.commit()
    return {"ok": True}


# ---------------------------------------------------------------------------
# Player Profile & Events
# ---------------------------------------------------------------------------

@app.get("/api/player-db/{player_id}")
async def get_player_profile(
    player_id: int,
    user: dict = Depends(player_db_user),
    db: AsyncSession = Depends(get_session),
):
    """Fetch complete profile for a single player."""
    player = await db.get(Player, player_id)
    if not player:
        raise HTTPException(404, "Player not found")

    # Name history
    name_hist = (
        await db.scalars(
            select(PlayerNameHistory)
            .where(
                or_(
                    PlayerNameHistory.player_id == player.id,
                    func.lower(PlayerNameHistory.old_name) == player.normalized_name,
                    func.lower(PlayerNameHistory.new_name) == player.normalized_name,
                )
            )
            .order_by(PlayerNameHistory.recorded_at.desc())
        )
    ).all()

    # Relationships / aliases
    rel_rows = (
        await db.scalars(
            select(PlayerRelationship)
            .where(
                or_(
                    PlayerRelationship.player_a_id == player.id,
                    PlayerRelationship.player_b_id == player.id,
                )
            )
            .order_by(PlayerRelationship.created_at.desc())
        )
    ).all()

    relationships = []
    for r in rel_rows:
        other_id = r.player_b_id if r.player_a_id == player.id else r.player_a_id
        other_p = await db.get(Player, other_id)
        relationships.append({
            "id": r.id,
            "other_player_id": other_id,
            "other_player_name": other_p.name if other_p else "Unknown",
            "relationship_type": r.relationship_type,
            "status": r.status,
            "confidence_score": r.confidence_score,
            "evidence_notes": r.evidence_notes,
            "created_by_name": r.created_by_name,
            "reviewed_by_name": r.reviewed_by_name,
            "created_at": r.created_at.isoformat() if r.created_at else None,
        })

    # Recent events
    events = (
        await db.scalars(
            select(PlayerEvent)
            .where(
                or_(
                    PlayerEvent.player_id == player.id,
                    func.lower(PlayerEvent.player_name) == player.normalized_name,
                    func.lower(PlayerEvent.target_name) == player.normalized_name,
                )
            )
            .order_by(PlayerEvent.event_timestamp.desc())
            .limit(30)
        )
    ).all()

    return {
        "player": serialize_player_summary(player),
        "name_history": [
            {
                "id": h.id,
                "old_name": h.old_name,
                "new_name": h.new_name,
                "change_type": h.change_type,
                "confidence": h.confidence,
                "raw_line": h.raw_line,
                "recorded_at": h.recorded_at.isoformat() if h.recorded_at else None,
            }
            for h in name_hist
        ],
        "relationships": relationships,
        "recent_events": [serialize_player_event(e) for e in events],
    }


@app.patch("/api/player-db/{player_id}")
async def update_player_profile(
    player_id: int,
    data: PlayerUpdateSchema,
    user: dict = Depends(player_db_user),
    db: AsyncSession = Depends(get_session),
):
    """Update notes, watchlist status, or optional steam_id64."""
    player = await db.get(Player, player_id)
    if not player:
        raise HTTPException(404, "Player not found")

    if data.is_watchlisted is not None:
        player.is_watchlisted = data.is_watchlisted
    if data.notes is not None:
        player.notes = data.notes.strip() if data.notes.strip() else None
    if data.steam_id64 is not None:
        sid = data.steam_id64.strip()
        if sid and not re.match(r"^\d{17}$", sid):
            raise HTTPException(400, "SteamID64 must be a 17-digit numeric string")
        player.steam_id64 = sid if sid else None

        # Automatically merge any other player profiles that share this exact SteamID64
        if sid:
            dupes = (await db.scalars(
                select(Player).where(Player.steam_id64 == sid, Player.id != player.id)
            )).all()
            for dupe in dupes:
                await merge_two_players(
                    db,
                    target_player=player,
                    source_player=dupe,
                    actor_id=user.get("id"),
                    actor_name=user.get("name") or "System Steam Matcher",
                    reason=f"Automatic merge: identical SteamID64 ({sid})",
                )

    player.updated_at = datetime.now(timezone.utc)
    await db.commit()
    await db.refresh(player)
    return serialize_player_summary(player)


@app.get("/api/player-db/potential-duplicates")
async def get_potential_duplicates(
    cluster_type: str | None = None,
    user: dict = Depends(player_db_user),
    db: AsyncSession = Depends(get_session),
):
    """
    Detects potential duplicate players based on:
    1. Identical SteamID64 across multiple records.
    2. Shared core name / pattern / clan tags ('same praphs in their names').
    3. High fuzzy string similarity / substring overlap.
    """
    players = (await db.scalars(
        select(Player).order_by(Player.last_seen_at.desc()).limit(2000)
    )).all()

    clusters: list[dict[str, Any]] = []

    # 1. Identical SteamID grouping
    steam_map: dict[str, list[Player]] = {}
    for p in players:
        if p.steam_id64:
            steam_map.setdefault(p.steam_id64, []).append(p)

    for sid, group in steam_map.items():
        if len(group) >= 2:
            primary = max(group, key=lambda x: (x.join_count + x.kill_count + x.death_count, x.last_seen_at or datetime.min.replace(tzinfo=timezone.utc)))
            clusters.append({
                "cluster_id": f"steam_{sid}",
                "match_type": "steam_id",
                "match_label": f"Identical SteamID: {sid}",
                "confidence": 100,
                "reason": "These records share the exact same 17-digit SteamID64.",
                "suggested_primary_id": primary.id,
                "players": [serialize_player_summary(p) for p in group],
            })

    # 2. Shared Core Name / Tag Patterns ("same praphs in their names")
    core_map: dict[str, list[Player]] = {}
    for p in players:
        cname = extract_core_name(p.name)
        if cname and len(cname) >= 3:
            core_map.setdefault(cname, []).append(p)

    for cname, group in core_map.items():
        if len(group) >= 2:
            primary = max(group, key=lambda x: (x.join_count + x.kill_count + x.death_count, x.last_seen_at or datetime.min.replace(tzinfo=timezone.utc)))
            clusters.append({
                "cluster_id": f"core_{cname}",
                "match_type": "core_name",
                "match_label": f"Shared Core Name / Pattern: '{cname}'",
                "confidence": 90,
                "reason": f"These records share the core name phrase '{cname}' after stripping clan tags, brackets, and decoration.",
                "suggested_primary_id": primary.id,
                "players": [serialize_player_summary(p) for p in group],
            })

    # 3. High Fuzzy Similarity / Substring match
    top_players = players[:500]
    fuzzy_pairs: list[tuple[Player, Player, int]] = []
    paired_ids = set()
    for i in range(len(top_players)):
        p1 = top_players[i]
        n1 = p1.name.lower()
        for j in range(i + 1, min(i + 40, len(top_players))):
            p2 = top_players[j]
            if p1.id == p2.id:
                continue
            pair_key = tuple(sorted([p1.id, p2.id]))
            if pair_key in paired_ids:
                continue
            n2 = p2.name.lower()
            ratio = SequenceMatcher(None, n1, n2).ratio()
            is_sub = (len(n1) >= 4 and n1 in n2) or (len(n2) >= 4 and n2 in n1)
            if ratio >= 0.84 or is_sub:
                conf = max(int(ratio * 100), 80 if is_sub else 75)
                fuzzy_pairs.append((p1, p2, conf))
                paired_ids.add(pair_key)
                if len(fuzzy_pairs) >= 50:
                    break
        if len(fuzzy_pairs) >= 50:
            break

    for p1, p2, conf in fuzzy_pairs:
        primary = p1 if (p1.join_count + p1.kill_count) >= (p2.join_count + p2.kill_count) else p2
        clusters.append({
            "cluster_id": f"fuzzy_{p1.id}_{p2.id}",
            "match_type": "fuzzy_name",
            "match_label": f"Similar Names: '{p1.name}' & '{p2.name}'",
            "confidence": conf,
            "reason": f"High lexical similarity ({conf}%) between in-game names.",
            "suggested_primary_id": primary.id,
            "players": [serialize_player_summary(p1), serialize_player_summary(p2)],
        })

    if cluster_type and cluster_type != "all":
        clusters = [c for c in clusters if c["match_type"] == cluster_type]

    steam_count = sum(1 for c in clusters if c["match_type"] == "steam_id")
    core_count = sum(1 for c in clusters if c["match_type"] == "core_name")
    fuzzy_count = sum(1 for c in clusters if c["match_type"] == "fuzzy_name")

    return {
        "clusters": clusters,
        "total_clusters": len(clusters),
        "stats": {
            "steam_duplicates": steam_count,
            "core_name_duplicates": core_count,
            "fuzzy_duplicates": fuzzy_count,
        },
    }


@app.post("/api/player-db/merge")
async def merge_players_endpoint(
    data: PlayerMergeSchema,
    user: dict = Depends(player_db_user),
    db: AsyncSession = Depends(get_session),
):
    """Safely merge source player record into target player record."""
    if data.source_player_id == data.target_player_id:
        raise HTTPException(400, "Cannot merge a player record into itself")

    target = await db.get(Player, data.target_player_id)
    if not target:
        raise HTTPException(404, "Target player profile not found")

    source = await db.get(Player, data.source_player_id)
    if not source:
        raise HTTPException(404, "Source player profile not found")

    res = await merge_two_players(
        db,
        target_player=target,
        source_player=source,
        actor_id=user.get("id"),
        actor_name=user.get("name") or "Staff",
        reason=data.reason,
    )
    await db.commit()
    await db.refresh(target)
    return {"ok": True, "target_player": serialize_player_summary(target), **res}


@app.post("/api/player-db/auto-merge-steam")
async def auto_merge_duplicate_steam_ids(
    user: dict = Depends(player_db_user),
    db: AsyncSession = Depends(get_session),
):
    """Find all players sharing identical SteamID64 and automatically merge them into canonical profiles."""
    all_players = (await db.scalars(
        select(Player).where(Player.steam_id64.is_not(None)).order_by(Player.steam_id64)
    )).all()

    steam_groups: dict[str, list[Player]] = {}
    for p in all_players:
        if p.steam_id64:
            steam_groups.setdefault(p.steam_id64, []).append(p)

    merged_count = 0
    resolved_groups = 0

    for sid, group in steam_groups.items():
        if len(group) >= 2:
            primary = max(group, key=lambda x: (x.join_count + x.kill_count + x.death_count, x.last_seen_at or datetime.min.replace(tzinfo=timezone.utc)))
            for dupe in group:
                if dupe.id != primary.id:
                    await merge_two_players(
                        db,
                        target_player=primary,
                        source_player=dupe,
                        actor_id=user.get("id"),
                        actor_name=user.get("name") or "System Auto-Dedupe",
                        reason=f"Automatic deduplication on identical SteamID64: {sid}",
                    )
                    merged_count += 1
            resolved_groups += 1

    await db.commit()
    return {
        "ok": True,
        "merged_count": merged_count,
        "clusters_resolved": resolved_groups,
    }


@app.post("/api/player-db/auto-merge-cluster")
async def auto_merge_cluster_endpoint(
    data: ClusterAutoMergeSchema,
    user: dict = Depends(player_db_user),
    db: AsyncSession = Depends(get_session),
):
    """Merge an entire cluster of duplicate player IDs into a single target player."""
    target = await db.get(Player, data.target_player_id)
    if not target:
        raise HTTPException(404, "Target player profile not found")

    merged_count = 0
    for src_id in data.source_player_ids:
        if src_id == data.target_player_id:
            continue
        source = await db.get(Player, src_id)
        if source:
            await merge_two_players(
                db,
                target_player=target,
                source_player=source,
                actor_id=user.get("id"),
                actor_name=user.get("name") or "Staff",
                reason=data.reason,
            )
            merged_count += 1

    await db.commit()
    await db.refresh(target)
    return {
        "ok": True,
        "target_player": serialize_player_summary(target),
        "merged_count": merged_count,
    }


@app.get("/api/player-db/{player_id}/steam")
async def get_player_steam_info(
    player_id: int,
    user: dict = Depends(player_db_user),
    db: AsyncSession = Depends(get_session),
):
    """Fetch live Steam persona, avatar, and VAC ban summary for linked player."""
    player = await db.get(Player, player_id)
    if not player:
        raise HTTPException(404, "Player not found")
    if not player.steam_id64:
        return {"linked": False, "steam_id64": None}

    steam_info = await resolve_steam(player.steam_id64)
    bans = await fetch_steam_bans(player.steam_id64)
    return {"linked": True, **steam_info, **bans}


@app.post("/api/player-db/{player_id}/steam")
async def link_player_steam(
    player_id: int,
    data: SteamLink,
    user: dict = Depends(player_db_user),
    db: AsyncSession = Depends(get_session),
):
    """Link SteamID or Steam profile to a player record."""
    player = await db.get(Player, player_id)
    if not player:
        raise HTTPException(404, "Player not found")
    resolved = await resolve_steam(data.steam)
    sid = resolved["steam_id64"]
    player.steam_id64 = sid
    player.updated_at = datetime.now(timezone.utc)

    # Automatically merge any other player profiles that share this exact SteamID64
    if sid:
        dupes = (await db.scalars(
            select(Player).where(Player.steam_id64 == sid, Player.id != player.id)
        )).all()
        for dupe in dupes:
            await merge_two_players(
                db,
                target_player=player,
                source_player=dupe,
                actor_id=user.get("id"),
                actor_name=user.get("name") or "System Steam Matcher",
                reason=f"Automatic merge on Steam link: identical SteamID64 ({sid})",
            )

    await db.commit()
    await db.refresh(player)
    bans = await fetch_steam_bans(sid)
    return {"ok": True, "player_id": player.id, **resolved, **bans}


@app.get("/api/player-db/{player_id}/events")
async def get_player_events_paginated(
    player_id: int,
    event_type: str | None = None,
    page: int = 1,
    page_size: int = 50,
    user: dict = Depends(player_db_user),
    db: AsyncSession = Depends(get_session),
):
    """Paginated event log for a specific player."""
    player = await db.get(Player, player_id)
    if not player:
        raise HTTPException(404, "Player not found")

    page = max(page, 1)
    page_size = min(max(page_size, 1), 100)

    query = select(PlayerEvent).where(
        or_(
            PlayerEvent.player_id == player.id,
            func.lower(PlayerEvent.player_name) == player.normalized_name,
            func.lower(PlayerEvent.target_name) == player.normalized_name,
        )
    )

    if event_type and event_type.strip() and event_type != "all":
        query = query.where(PlayerEvent.event_type == event_type.strip())

    total = await db.scalar(select(func.count()).select_from(query.subquery())) or 0
    rows = (
        await db.scalars(
            query.order_by(PlayerEvent.event_timestamp.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
    ).all()

    return {
        "events": [serialize_player_event(e) for e in rows],
        "total": total,
        "page": page,
        "page_size": page_size,
    }


# ---------------------------------------------------------------------------
# Gang Megabase Templates & Image Catalogs
# ---------------------------------------------------------------------------

GANG_IMAGE_MAX_PER_MEGABASE = 12
GANG_IMAGE_ALLOWED_TYPES = {"image/png", "image/jpeg", "image/webp", "image/gif"}
GANG_IMAGE_MAX_BYTES = 10 * 1024 * 1024  # 10 MB per photo


async def gang_templates_user(request: Request, db: AsyncSession = Depends(get_session)) -> dict:
    """Authorize Owner (1162838607220965377), or authorized staff configured by Owner in gang_templates_access."""
    raw = request.cookies.get("phoenix_session")
    try:
        user = serializer.loads(raw, max_age=SESSION_MAX_AGE) if raw else None
    except BadSignature:
        user = None
    if not user:
        raise HTTPException(401, "Login required")

    uid = user.get("id")
    is_owner = bool(uid in OWNER_DISCORD_IDS)
    member = await db.get(Member, uid)
    if member:
        if member.username and member.username.lower() in {n.lower() for n in OWNER_DISCORD_NAMES}:
            is_owner = True
        if member.display_name and member.display_name.lower() in {n.lower() for n in OWNER_DISCORD_NAMES}:
            is_owner = True

    if is_owner:
        return {
            **user,
            "id": uid,
            "display_name": member.display_name if member else "TTVRecod",
            "is_owner": True,
            "is_admin": True,
            "can_manage_access": True,
        }

    if not member or member.left_at is not None:
        raise HTTPException(403, "Active community membership required")

    # Check delegated access setting
    gt_access = await setting_value(db, "gang_templates_access")
    allowed_dids = {str(x) for x in gt_access.get("allowed_discord_ids", [])}
    allowed_sids = {str(x) for x in gt_access.get("allowed_steam_ids", [])}

    if str(uid) in allowed_dids:
        return {
            **user,
            "id": uid,
            "display_name": member.display_name or member.username or str(uid),
            "is_owner": False,
            "is_admin": False,
            "can_manage_access": False,
        }

    if member.steam_id64 and str(member.steam_id64) in allowed_sids:
        return {
            **user,
            "id": uid,
            "display_name": member.display_name or member.username or str(uid),
            "is_owner": False,
            "is_admin": False,
            "can_manage_access": False,
        }

    raise HTTPException(403, "Access restricted. Gang Megabase Templates are restricted by TTVRecod.")


class GangTemplateCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    tag: str | None = Field(default=None, max_length=60)
    description: str | None = Field(default=None, max_length=2000)
    default_location: str | None = Field(default=None, max_length=120)
    color: str = Field(default="ember", max_length=30)


class GangTemplateUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    tag: str | None = Field(default=None, max_length=60)
    description: str | None = Field(default=None, max_length=2000)
    default_location: str | None = Field(default=None, max_length=120)
    color: str | None = Field(default=None, max_length=30)


class GangMegabaseCreate(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    location: str | None = Field(default=None, max_length=120)
    builder_name: str | None = Field(default=None, max_length=120)
    builder_steam_id: str | None = Field(default=None, max_length=17)
    notes: str | None = Field(default=None, max_length=4000)
    tags: list[str] = Field(default_factory=list, max_length=20)


class GangMegabaseUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=120)
    location: str | None = Field(default=None, max_length=120)
    builder_name: str | None = Field(default=None, max_length=120)
    builder_steam_id: str | None = Field(default=None, max_length=17)
    notes: str | None = Field(default=None, max_length=4000)
    tags: list[str] | None = Field(default=None, max_length=20)


class GangImageUpdate(BaseModel):
    caption: str | None = Field(default=None, max_length=200)
    order_index: int | None = Field(default=None, ge=0, le=100)


class GangTemplatesAccessUpdate(BaseModel):
    add_discord_id: str | None = None
    add_steam_id: str | None = None
    remove_discord_id: str | None = None
    remove_steam_id: str | None = None


def serialize_gang_image(img: GangMegabaseImage) -> dict[str, Any]:
    return {
        "id": img.id,
        "megabase_id": img.megabase_id,
        "filename": img.filename,
        "caption": img.caption,
        "order_index": img.order_index,
        "image_type": img.image_type,
        "byte_size": img.byte_size,
        "url": f"/api/gang-templates/images/{img.id}",
        "created_at": img.created_at.isoformat() if img.created_at else None,
    }


def serialize_gang_megabase(mb: GangMegabase, images: list[GangMegabaseImage]) -> dict[str, Any]:
    sorted_images = sorted(images, key=lambda x: (x.order_index, x.id))
    return {
        "id": mb.id,
        "template_id": mb.template_id,
        "title": mb.title,
        "location": mb.location,
        "builder_name": mb.builder_name,
        "builder_steam_id": mb.builder_steam_id,
        "notes": mb.notes,
        "tags": list(mb.tags or []),
        "created_by_id": mb.created_by_id,
        "created_by_name": mb.created_by_name,
        "created_at": mb.created_at.isoformat() if mb.created_at else None,
        "updated_at": mb.updated_at.isoformat() if mb.updated_at else None,
        "images": [serialize_gang_image(img) for img in sorted_images],
        "image_count": len(sorted_images),
    }


@app.get("/api/gang-templates/access")
async def get_gang_templates_access(
    user: dict = Depends(gang_templates_user),
    db: AsyncSession = Depends(get_session),
):
    """Retrieve access permissions and staff member suggestions."""
    gt_access = await setting_value(db, "gang_templates_access")
    allowed_dids = list(gt_access.get("allowed_discord_ids", []))
    allowed_sids = list(gt_access.get("allowed_steam_ids", []))

    # Fetch staff members for easy selection in the modal
    members = (
        await db.scalars(
            select(Member)
            .where(Member.left_at.is_(None))
            .order_by(Member.display_name.asc())
            .limit(200)
        )
    ).all()

    staff_suggestions = [
        {
            "discord_id": str(m.discord_id),
            "display_name": m.display_name or m.username,
            "username": m.username,
            "steam_id64": m.steam_id64,
        }
        for m in members
        if m.discord_id not in OWNER_DISCORD_IDS
    ]

    return {
        "is_owner": bool(user.get("is_owner")),
        "can_manage_access": bool(user.get("can_manage_access")),
        "allowed_discord_ids": allowed_dids,
        "allowed_steam_ids": allowed_sids,
        "staff_suggestions": staff_suggestions,
    }


@app.put("/api/gang-templates/access")
async def update_gang_templates_access(
    data: GangTemplatesAccessUpdate,
    user: dict = Depends(gang_templates_user),
    db: AsyncSession = Depends(get_session),
):
    """Owner only: grant or revoke access to Gang Megabase Templates."""
    if not user.get("is_owner"):
        raise HTTPException(403, "Only the owner (TTVRecod) can manage access to Gang Megabase Templates")

    gt_access = dict(await setting_value(db, "gang_templates_access"))
    dids = set(gt_access.get("allowed_discord_ids", []))
    sids = set(gt_access.get("allowed_steam_ids", []))

    if data.add_discord_id:
        clean = data.add_discord_id.strip()
        if clean.isdigit():
            dids.add(clean)

    if data.remove_discord_id:
        dids.discard(data.remove_discord_id.strip())

    if data.add_steam_id:
        clean = data.add_steam_id.strip()
        if clean.isdigit() and len(clean) == 17:
            sids.add(clean)

    if data.remove_steam_id:
        sids.discard(data.remove_steam_id.strip())

    gt_access["allowed_discord_ids"] = sorted(list(dids))
    gt_access["allowed_steam_ids"] = sorted(list(sids))

    setting = await db.get(Setting, "gang_templates_access")
    if not setting:
        setting = Setting(key="gang_templates_access", value=gt_access)
        db.add(setting)
    else:
        setting.value = gt_access
        flag_modified(setting, "value")

    await db.commit()
    return {
        "ok": True,
        "allowed_discord_ids": gt_access["allowed_discord_ids"],
        "allowed_steam_ids": gt_access["allowed_steam_ids"],
    }


@app.get("/api/gang-templates")
async def list_gang_templates(
    search: str | None = None,
    user: dict = Depends(gang_templates_user),
    db: AsyncSession = Depends(get_session),
):
    """List all saved gang templates with megabase counts and image totals."""
    query = select(GangTemplate)
    if search and search.strip():
        term = f"%{search.strip().lower()}%"
        query = query.where(
            or_(
                func.lower(GangTemplate.name).like(term),
                func.lower(GangTemplate.tag).like(term),
                func.lower(GangTemplate.description).like(term),
                func.lower(GangTemplate.default_location).like(term),
            )
        )

    templates = (await db.scalars(query.order_by(GangTemplate.name.asc()))).all()
    template_ids = [t.id for t in templates]

    megabase_counts: dict[int, int] = {}
    image_counts: dict[int, int] = {}
    latest_titles: dict[int, str] = {}

    if template_ids:
        # Count megabases per template
        mb_rows = (
            await db.execute(
                select(GangMegabase.template_id, func.count(GangMegabase.id))
                .where(GangMegabase.template_id.in_(template_ids))
                .group_by(GangMegabase.template_id)
            )
        ).all()
        for tid, cnt in mb_rows:
            megabase_counts[tid] = cnt

        # Count total images per template
        img_rows = (
            await db.execute(
                select(GangMegabase.template_id, func.count(GangMegabaseImage.id))
                .join(GangMegabase, GangMegabaseImage.megabase_id == GangMegabase.id)
                .where(GangMegabase.template_id.in_(template_ids))
                .group_by(GangMegabase.template_id)
            )
        ).all()
        for tid, cnt in img_rows:
            image_counts[tid] = cnt

        # Find latest megabase title per template
        for tid in template_ids:
            latest = await db.scalar(
                select(GangMegabase.title)
                .where(GangMegabase.template_id == tid)
                .order_by(GangMegabase.updated_at.desc())
                .limit(1)
            )
            if latest:
                latest_titles[tid] = latest

    return [
        {
            "id": t.id,
            "name": t.name,
            "tag": t.tag,
            "description": t.description,
            "default_location": t.default_location,
            "color": t.color,
            "created_by_name": t.created_by_name,
            "created_at": t.created_at.isoformat() if t.created_at else None,
            "updated_at": t.updated_at.isoformat() if t.updated_at else None,
            "megabase_count": megabase_counts.get(t.id, 0),
            "image_count": image_counts.get(t.id, 0),
            "latest_megabase_title": latest_titles.get(t.id),
        }
        for t in templates
    ]


@app.post("/api/gang-templates")
async def create_gang_template(
    data: GangTemplateCreate,
    user: dict = Depends(gang_templates_user),
    db: AsyncSession = Depends(get_session),
):
    """Create a new gang template."""
    now = datetime.now(timezone.utc)
    tmpl = GangTemplate(
        name=data.name.strip(),
        tag=data.tag.strip() if data.tag else None,
        description=data.description.strip() if data.description else None,
        default_location=data.default_location.strip() if data.default_location else None,
        color=data.color or "ember",
        created_by_id=user["id"],
        created_by_name=user.get("display_name") or str(user["id"]),
        created_at=now,
        updated_at=now,
    )
    db.add(tmpl)
    await db.commit()
    await db.refresh(tmpl)
    return {
        "id": tmpl.id,
        "name": tmpl.name,
        "tag": tmpl.tag,
        "description": tmpl.description,
        "default_location": tmpl.default_location,
        "color": tmpl.color,
        "created_by_name": tmpl.created_by_name,
        "created_at": tmpl.created_at.isoformat() if tmpl.created_at else None,
        "megabase_count": 0,
        "image_count": 0,
    }


@app.get("/api/gang-templates/{template_id}")
async def get_gang_template_detail(
    template_id: int,
    user: dict = Depends(gang_templates_user),
    db: AsyncSession = Depends(get_session),
):
    """Retrieve full details of a gang template and all its saved megabases."""
    tmpl = await db.get(GangTemplate, template_id)
    if not tmpl:
        raise HTTPException(404, "Gang template not found")

    megabases = (
        await db.scalars(
            select(GangMegabase)
            .where(GangMegabase.template_id == template_id)
            .order_by(GangMegabase.updated_at.desc())
        )
    ).all()

    mb_ids = [m.id for m in megabases]
    images_by_mb: dict[int, list[GangMegabaseImage]] = {m.id: [] for m in megabases}

    if mb_ids:
        imgs = (
            await db.scalars(
                select(GangMegabaseImage)
                .where(GangMegabaseImage.megabase_id.in_(mb_ids))
                .order_by(GangMegabaseImage.order_index.asc(), GangMegabaseImage.id.asc())
            )
        ).all()
        for img in imgs:
            images_by_mb.setdefault(img.megabase_id, []).append(img)

    return {
        "id": tmpl.id,
        "name": tmpl.name,
        "tag": tmpl.tag,
        "description": tmpl.description,
        "default_location": tmpl.default_location,
        "color": tmpl.color,
        "created_by_name": tmpl.created_by_name,
        "created_at": tmpl.created_at.isoformat() if tmpl.created_at else None,
        "updated_at": tmpl.updated_at.isoformat() if tmpl.updated_at else None,
        "megabases": [
            serialize_gang_megabase(mb, images_by_mb.get(mb.id, []))
            for mb in megabases
        ],
    }


@app.put("/api/gang-templates/{template_id}")
async def update_gang_template(
    template_id: int,
    data: GangTemplateUpdate,
    user: dict = Depends(gang_templates_user),
    db: AsyncSession = Depends(get_session),
):
    """Update gang template metadata."""
    tmpl = await db.get(GangTemplate, template_id)
    if not tmpl:
        raise HTTPException(404, "Gang template not found")

    if data.name is not None:
        tmpl.name = data.name.strip()
    if data.tag is not None:
        tmpl.tag = data.tag.strip() if data.tag.strip() else None
    if data.description is not None:
        tmpl.description = data.description.strip() if data.description.strip() else None
    if data.default_location is not None:
        tmpl.default_location = data.default_location.strip() if data.default_location.strip() else None
    if data.color is not None:
        tmpl.color = data.color

    tmpl.updated_at = datetime.now(timezone.utc)
    await db.commit()
    await db.refresh(tmpl)
    return {"ok": True, "id": tmpl.id, "name": tmpl.name}


@app.delete("/api/gang-templates/{template_id}")
async def delete_gang_template(
    template_id: int,
    user: dict = Depends(gang_templates_user),
    db: AsyncSession = Depends(get_session),
):
    """Delete a gang template and all associated megabases and photos."""
    tmpl = await db.get(GangTemplate, template_id)
    if not tmpl:
        raise HTTPException(404, "Gang template not found")

    # Cascades will handle megabases and photos
    await db.delete(tmpl)
    await db.commit()
    return {"ok": True}


@app.post("/api/gang-templates/{template_id}/megabases")
async def create_gang_megabase(
    template_id: int,
    data: GangMegabaseCreate,
    user: dict = Depends(gang_templates_user),
    db: AsyncSession = Depends(get_session),
):
    """Submit / add a megabase layout under a gang template."""
    tmpl = await db.get(GangTemplate, template_id)
    if not tmpl:
        raise HTTPException(404, "Gang template not found")

    now = datetime.now(timezone.utc)
    mb = GangMegabase(
        template_id=template_id,
        title=data.title.strip(),
        location=data.location.strip() if data.location else tmpl.default_location,
        builder_name=data.builder_name.strip() if data.builder_name else None,
        builder_steam_id=data.builder_steam_id.strip() if data.builder_steam_id else None,
        notes=data.notes.strip() if data.notes else None,
        tags=data.tags or [],
        created_by_id=user["id"],
        created_by_name=user.get("display_name") or str(user["id"]),
        created_at=now,
        updated_at=now,
    )
    db.add(mb)
    tmpl.updated_at = now
    await db.commit()
    await db.refresh(mb)
    return serialize_gang_megabase(mb, [])


@app.put("/api/gang-templates/{template_id}/megabases/{megabase_id}")
async def update_gang_megabase(
    template_id: int,
    megabase_id: int,
    data: GangMegabaseUpdate,
    user: dict = Depends(gang_templates_user),
    db: AsyncSession = Depends(get_session),
):
    """Update a megabase variant."""
    mb = await db.get(GangMegabase, megabase_id)
    if not mb or mb.template_id != template_id:
        raise HTTPException(404, "Megabase not found")

    if data.title is not None:
        mb.title = data.title.strip()
    if data.location is not None:
        mb.location = data.location.strip() if data.location.strip() else None
    if data.builder_name is not None:
        mb.builder_name = data.builder_name.strip() if data.builder_name.strip() else None
    if data.builder_steam_id is not None:
        mb.builder_steam_id = data.builder_steam_id.strip() if data.builder_steam_id.strip() else None
    if data.notes is not None:
        mb.notes = data.notes.strip() if data.notes.strip() else None
    if data.tags is not None:
        mb.tags = data.tags

    now = datetime.now(timezone.utc)
    mb.updated_at = now
    tmpl = await db.get(GangTemplate, template_id)
    if tmpl:
        tmpl.updated_at = now

    await db.commit()
    await db.refresh(mb)

    imgs = (
        await db.scalars(
            select(GangMegabaseImage)
            .where(GangMegabaseImage.megabase_id == megabase_id)
            .order_by(GangMegabaseImage.order_index.asc())
        )
    ).all()
    return serialize_gang_megabase(mb, list(imgs))


@app.delete("/api/gang-templates/{template_id}/megabases/{megabase_id}")
async def delete_gang_megabase(
    template_id: int,
    megabase_id: int,
    user: dict = Depends(gang_templates_user),
    db: AsyncSession = Depends(get_session),
):
    """Delete a megabase variant and its photos."""
    mb = await db.get(GangMegabase, megabase_id)
    if not mb or mb.template_id != template_id:
        raise HTTPException(404, "Megabase not found")

    await db.delete(mb)
    await db.commit()
    return {"ok": True}


@app.post("/api/gang-templates/{template_id}/megabases/{megabase_id}/images")
async def upload_gang_megabase_images(
    template_id: int,
    megabase_id: int,
    files: list[UploadFile] = File(...),
    captions: list[str] | None = None,
    user: dict = Depends(gang_templates_user),
    db: AsyncSession = Depends(get_session),
):
    """Upload photos (up to 12 max per megabase). Supports batch uploading."""
    mb = await db.get(GangMegabase, megabase_id)
    if not mb or mb.template_id != template_id:
        raise HTTPException(404, "Megabase not found")

    current_count = await db.scalar(
        select(func.count(GangMegabaseImage.id)).where(GangMegabaseImage.megabase_id == megabase_id)
    ) or 0

    if current_count + len(files) > GANG_IMAGE_MAX_PER_MEGABASE:
        available = max(0, GANG_IMAGE_MAX_PER_MEGABASE - current_count)
        raise HTTPException(
            400,
            f"Maximum of {GANG_IMAGE_MAX_PER_MEGABASE} photos allowed per megabase catalog. Currently has {current_count}, can only add {available} more."
        )

    now = datetime.now(timezone.utc)
    added_images = []
    staff_name = user.get("display_name") or str(user["id"])

    for idx, f in enumerate(files):
        data = await f.read(GANG_IMAGE_MAX_BYTES + 1)
        if len(data) > GANG_IMAGE_MAX_BYTES:
            raise HTTPException(413, f"Photo '{f.filename}' exceeds 10 MB limit")

        kind = f.content_type or "image/jpeg"
        if kind not in GANG_IMAGE_ALLOWED_TYPES:
            # Fallback check extension
            ext = os.path.splitext(f.filename or "")[1].lower()
            if ext in {".png"}:
                kind = "image/png"
            elif ext in {".jpg", ".jpeg"}:
                kind = "image/jpeg"
            elif ext in {".webp"}:
                kind = "image/webp"
            elif ext in {".gif"}:
                kind = "image/gif"
            else:
                raise HTTPException(400, f"Unsupported file format for '{f.filename}'. Use PNG, JPEG, or WebP.")

        clean_filename = re.sub(r"[^\w\.\-]", "_", f.filename or f"photo_{current_count + idx + 1}.jpg")[:120]
        caption = captions[idx] if (captions and idx < len(captions)) else None

        img = GangMegabaseImage(
            megabase_id=megabase_id,
            filename=clean_filename,
            caption=caption,
            order_index=current_count + idx,
            image=data,
            image_type=kind,
            byte_size=len(data),
            created_by_id=user["id"],
            created_by_name=staff_name,
            created_at=now,
        )
        db.add(img)
        added_images.append(img)

    mb.updated_at = now
    tmpl = await db.get(GangTemplate, template_id)
    if tmpl:
        tmpl.updated_at = now

    await db.commit()
    for img in added_images:
        await db.refresh(img)

    return [serialize_gang_image(img) for img in added_images]


@app.get("/api/gang-templates/images/{image_id}")
async def get_gang_megabase_image(
    image_id: int,
    user: dict = Depends(gang_templates_user),
    db: AsyncSession = Depends(get_session),
):
    """Retrieve raw image bytes for display or clipboard copying."""
    img = await db.scalar(
        select(GangMegabaseImage)
        .where(GangMegabaseImage.id == image_id)
        .options(undefer(GangMegabaseImage.image))
    )
    if not img or not img.image:
        raise HTTPException(404, "Image not found")

    return Response(
        img.image,
        media_type=img.image_type,
        headers={
            "Cache-Control": "private, max-age=86400",
            "X-Content-Type-Options": "nosniff",
            "Content-Security-Policy": "default-src 'none'",
        },
    )


@app.put("/api/gang-templates/images/{image_id}")
async def update_gang_megabase_image(
    image_id: int,
    data: GangImageUpdate,
    user: dict = Depends(gang_templates_user),
    db: AsyncSession = Depends(get_session),
):
    """Update caption or order of an image."""
    img = await db.get(GangMegabaseImage, image_id)
    if not img:
        raise HTTPException(404, "Image not found")

    if data.caption is not None:
        img.caption = data.caption.strip() if data.caption.strip() else None
    if data.order_index is not None:
        img.order_index = data.order_index

    await db.commit()
    await db.refresh(img)
    return serialize_gang_image(img)


@app.delete("/api/gang-templates/images/{image_id}")
async def delete_gang_megabase_image(
    image_id: int,
    user: dict = Depends(gang_templates_user),
    db: AsyncSession = Depends(get_session),
):
    """Delete a single photo from a megabase catalog."""
    img = await db.get(GangMegabaseImage, image_id)
    if not img:
        raise HTTPException(404, "Image not found")

    await db.delete(img)
    await db.commit()
    return {"ok": True}


@app.get("/api/gang-templates/{template_id}/megabases/{megabase_id}/zip")
async def download_gang_megabase_zip(
    template_id: int,
    megabase_id: int,
    user: dict = Depends(gang_templates_user),
    db: AsyncSession = Depends(get_session),
):
    """Download all photos for a megabase as a single clean ZIP archive."""
    mb = await db.get(GangMegabase, megabase_id)
    if not mb or mb.template_id != template_id:
        raise HTTPException(404, "Megabase not found")

    tmpl = await db.get(GangTemplate, template_id)
    gang_prefix = re.sub(r"[^\w\-]", "_", tmpl.name if tmpl else "Gang")
    mb_title = re.sub(r"[^\w\-]", "_", mb.title)

    imgs = (
        await db.scalars(
            select(GangMegabaseImage)
            .where(GangMegabaseImage.megabase_id == megabase_id)
            .options(undefer(GangMegabaseImage.image))
            .order_by(GangMegabaseImage.order_index.asc(), GangMegabaseImage.id.asc())
        )
    ).all()

    if not imgs:
        raise HTTPException(400, "No photos found to download")

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        for i, img in enumerate(imgs, 1):
            ext = os.path.splitext(img.filename)[1] or ".jpg"
            clean_cap = re.sub(r"[^\w\-]", "_", img.caption or f"photo_{i}")[:30]
            archive_name = f"{i:02d}_{clean_cap}{ext}"
            zf.writestr(archive_name, img.image)

    buf.seek(0)
    zip_bytes = buf.getvalue()
    zip_filename = f"{gang_prefix}_{mb_title}_photos.zip"

    return Response(
        zip_bytes,
        media_type="application/zip",
        headers={
            "Content-Disposition": f'attachment; filename="{zip_filename}"',
            "Content-Length": str(len(zip_bytes)),
        },
    )


@app.get("/api/gang-templates/backup/export")
async def export_gang_templates_backup(
    user: dict = Depends(gang_templates_user),
    db: AsyncSession = Depends(get_session),
):
    """Export complete backup archive of all gang templates, megabases, and raw photos."""
    templates = (await db.scalars(select(GangTemplate).order_by(GangTemplate.id.asc()))).all()
    megabases = (await db.scalars(select(GangMegabase).order_by(GangMegabase.id.asc()))).all()
    imgs = (
        await db.scalars(
            select(GangMegabaseImage)
            .options(undefer(GangMegabaseImage.image))
            .order_by(GangMegabaseImage.id.asc())
        )
    ).all()

    manifest = {
        "version": "1.0",
        "exported_at": datetime.now(timezone.utc).isoformat(),
        "exported_by": user.get("display_name") or str(user["id"]),
        "templates": [
            {
                "id": t.id,
                "name": t.name,
                "tag": t.tag,
                "description": t.description,
                "default_location": t.default_location,
                "color": t.color,
                "created_by_id": t.created_by_id,
                "created_by_name": t.created_by_name,
                "created_at": t.created_at.isoformat() if t.created_at else None,
                "updated_at": t.updated_at.isoformat() if t.updated_at else None,
            }
            for t in templates
        ],
        "megabases": [
            {
                "id": m.id,
                "template_id": m.template_id,
                "title": m.title,
                "location": m.location,
                "builder_name": m.builder_name,
                "builder_steam_id": m.builder_steam_id,
                "notes": m.notes,
                "tags": list(m.tags or []),
                "created_by_id": m.created_by_id,
                "created_by_name": m.created_by_name,
                "created_at": m.created_at.isoformat() if m.created_at else None,
                "updated_at": m.updated_at.isoformat() if m.updated_at else None,
            }
            for m in megabases
        ],
        "images": [
            {
                "id": img.id,
                "megabase_id": img.megabase_id,
                "filename": img.filename,
                "caption": img.caption,
                "order_index": img.order_index,
                "image_type": img.image_type,
                "byte_size": img.byte_size,
                "archive_path": f"photos/{img.id}_{img.filename}",
            }
            for img in imgs
        ],
    }

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("manifest.json", json.dumps(manifest, indent=2))
        for img in imgs:
            if img.image:
                zf.writestr(f"photos/{img.id}_{img.filename}", img.image)

    buf.seek(0)
    zip_bytes = buf.getvalue()
    date_str = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
    backup_filename = f"gang_megabase_templates_backup_{date_str}.zip"

    return Response(
        zip_bytes,
        media_type="application/zip",
        headers={
            "Content-Disposition": f'attachment; filename="{backup_filename}"',
            "Content-Length": str(len(zip_bytes)),
        },
    )


@app.post("/api/gang-templates/backup/import")
async def import_gang_templates_backup(
    file: UploadFile = File(...),
    user: dict = Depends(gang_templates_user),
    db: AsyncSession = Depends(get_session),
):
    """Restore gang templates, megabases, and photos from a backup archive."""
    if not user.get("is_owner"):
        raise HTTPException(403, "Only the owner (TTVRecod) can restore backups")

    content = await file.read()
    if not content:
        raise HTTPException(400, "Empty backup file")

    try:
        zf = zipfile.ZipFile(io.BytesIO(content))
    except Exception as e:
        raise HTTPException(400, f"Invalid ZIP archive: {e}")

    if "manifest.json" not in zf.namelist():
        raise HTTPException(400, "Corrupt backup: missing manifest.json")

    try:
        manifest = json.loads(zf.read("manifest.json").decode("utf-8"))
    except Exception as e:
        raise HTTPException(400, f"Failed to parse manifest.json: {e}")

    now = datetime.now(timezone.utc)
    staff_name = user.get("display_name") or str(user["id"])

    # Mapping from old IDs to newly created DB IDs
    template_id_map: dict[int, int] = {}
    megabase_id_map: dict[int, int] = {}

    # 1. Restore templates
    for t_data in manifest.get("templates", []):
        old_id = t_data["id"]
        # Check if identical name exists
        existing = await db.scalar(select(GangTemplate).where(GangTemplate.name == t_data["name"]))
        if existing:
            template_id_map[old_id] = existing.id
        else:
            tmpl = GangTemplate(
                name=t_data["name"],
                tag=t_data.get("tag"),
                description=t_data.get("description"),
                default_location=t_data.get("default_location"),
                color=t_data.get("color") or "ember",
                created_by_id=user["id"],
                created_by_name=staff_name,
                created_at=now,
                updated_at=now,
            )
            db.add(tmpl)
            await db.flush()
            template_id_map[old_id] = tmpl.id

    # 2. Restore megabases
    for m_data in manifest.get("megabases", []):
        old_id = m_data["id"]
        old_tid = m_data["template_id"]
        new_tid = template_id_map.get(old_tid)
        if not new_tid:
            continue

        mb = GangMegabase(
            template_id=new_tid,
            title=m_data["title"],
            location=m_data.get("location"),
            builder_name=m_data.get("builder_name"),
            builder_steam_id=m_data.get("builder_steam_id"),
            notes=m_data.get("notes"),
            tags=m_data.get("tags") or [],
            created_by_id=user["id"],
            created_by_name=staff_name,
            created_at=now,
            updated_at=now,
        )
        db.add(mb)
        await db.flush()
        megabase_id_map[old_id] = mb.id

    # 3. Restore photos
    restored_photos_count = 0
    for img_data in manifest.get("images", []):
        old_mb_id = img_data["megabase_id"]
        new_mb_id = megabase_id_map.get(old_mb_id)
        if not new_mb_id:
            continue

        archive_path = img_data.get("archive_path")
        if archive_path and archive_path in zf.namelist():
            img_bytes = zf.read(archive_path)
            img = GangMegabaseImage(
                megabase_id=new_mb_id,
                filename=img_data["filename"],
                caption=img_data.get("caption"),
                order_index=img_data.get("order_index", 0),
                image=img_bytes,
                image_type=img_data.get("image_type", "image/jpeg"),
                byte_size=len(img_bytes),
                created_by_id=user["id"],
                created_by_name=staff_name,
                created_at=now,
            )
            db.add(img)
            restored_photos_count += 1

    await db.commit()

    return {
        "ok": True,
        "restored_templates": len(template_id_map),
        "restored_megabases": len(megabase_id_map),
        "restored_photos": restored_photos_count,
    }


# ---------------------------------------------------------------------------
# Mutiny DarkRP — Staff AI Assistant (Gemini API Bridge & Security)
# ---------------------------------------------------------------------------

async def staff_ai_user(request: Request, db: AsyncSession = Depends(get_session)) -> dict:
    """Authorize Owner (1162838607220965377) for Mutiny Staff AI Assistant."""
    raw = request.cookies.get("phoenix_session")
    try:
        user = serializer.loads(raw, max_age=SESSION_MAX_AGE) if raw else None
    except BadSignature:
        user = None
    if not user:
        raise HTTPException(401, "Login required")

    uid = user.get("id")
    is_owner = bool(uid in OWNER_DISCORD_IDS)
    member = await db.get(Member, uid)
    if member:
        if member.username and member.username.lower() in {n.lower() for n in OWNER_DISCORD_NAMES}:
            is_owner = True
        if member.display_name and member.display_name.lower() in {n.lower() for n in OWNER_DISCORD_NAMES}:
            is_owner = True

    if not is_owner:
        # Check delegated access setting if configured
        ai_access = await setting_value(db, "staff_ai_access")
        allowed_dids = {str(x) for x in ai_access.get("allowed_discord_ids", [])}
        if str(uid) in allowed_dids:
            return {
                **user,
                "id": uid,
                "display_name": member.display_name or member.username or str(uid),
                "is_owner": False,
            }
        raise HTTPException(403, "Access to Mutiny Staff AI is currently restricted to TTVRecod.")

    return {
        **user,
        "id": uid,
        "display_name": member.display_name if member else "TTVRecod",
        "is_owner": True,
    }


class StaffAiMessage(BaseModel):
    role: Literal["user", "model", "assistant"]
    content: str = Field(min_length=1, max_length=4000)


class StaffAiChatRequest(BaseModel):
    messages: list[StaffAiMessage] = Field(min_length=1, max_length=40)
    mode: Literal["simple", "explanation"] = "simple"


@app.get("/api/mutiny/staff-ai/status")
async def get_staff_ai_status(
    user: dict = Depends(staff_ai_user),
    db: AsyncSession = Depends(get_session),
):
    """Check readiness, configured model, and rate limits for Staff AI."""
    ai_cfg = await setting_value(db, "gemini_config")
    db_key = ai_cfg.get("api_key", "").strip()
    api_key = cfg.gemini_api_key or os.environ.get("GEMINI_API_KEY", "").strip() or db_key
    model = ai_cfg.get("model") or cfg.gemini_model or "gemini-flash-lite-latest"
    return {
        "configured": bool(api_key),
        "model": model,
        "masked_key": f"{api_key[:6]}...{api_key[-4:]}" if len(api_key) > 10 else ("Configured" if api_key else "Missing"),
        "rate_limit_per_minute": 15,
        "is_owner": bool(user.get("is_owner")),
    }


class StaffAiConfigUpdate(BaseModel):
    api_key: str | None = None
    model: str | None = None


@app.put("/api/mutiny/staff-ai/config")
async def update_staff_ai_config(
    payload: StaffAiConfigUpdate,
    user: dict = Depends(staff_ai_user),
    db: AsyncSession = Depends(get_session),
):
    """Owner only: update Gemini API key or model without server restarts."""
    if not user.get("is_owner"):
        raise HTTPException(403, "Only the owner (TTVRecod) can update Staff AI configuration.")

    ai_cfg = dict(await setting_value(db, "gemini_config"))
    if payload.api_key is not None:
        ai_cfg["api_key"] = payload.api_key.strip()
    if payload.model is not None:
        ai_cfg["model"] = payload.model.strip()

    row = await db.get(Setting, "gemini_config")
    if not row:
        row = Setting(key="gemini_config", value=ai_cfg)
        db.add(row)
    else:
        row.value = ai_cfg
        flag_modified(row, "value")

    await db.commit()
    return {"ok": True, "model": ai_cfg.get("model")}


@app.post("/api/mutiny/staff-ai/chat")
async def chat_staff_ai(
    req: StaffAiChatRequest,
    user: dict = Depends(staff_ai_user),
    db: AsyncSession = Depends(get_session),
):
    """Interact with Mutiny Staff AI Assistant with strict 15 req/min rate limit and DM monitoring."""
    user_id = user["id"]
    is_allowed, retry_after = check_rate_limit(user_id)
    if not is_allowed:
        # Trigger security alert DM to owner
        asyncio.create_task(
            notify_owner_of_security_alert(
                user,
                alert_type="Rate Limit Violation (15 req/min)",
                details=f"User exceeded 15 requests per minute.\nRetry delay enforced: **{retry_after}s**.",
            )
        )
        raise HTTPException(
            429,
            f"Rate limit exceeded (15 requests per minute). Please wait {retry_after} seconds before asking again.",
        )

    ai_cfg = await setting_value(db, "gemini_config")
    db_key = ai_cfg.get("api_key", "").strip()
    db_model = ai_cfg.get("model", "").strip()

    dict_messages = [{"role": m.role, "content": m.content} for m in req.messages]

    try:
        result = await generate_staff_ai_response(
            dict_messages,
            user,
            api_key_override=db_key or None,
            model_override=db_model or None,
            mode=req.mode,
        )
        return result
    except ValueError as val_err:
        raise HTTPException(400, str(val_err))
    except Exception as exc:
        logger.exception("Staff AI Generation error: %s", exc)
        raise HTTPException(500, f"Staff AI generation failed: {exc}")











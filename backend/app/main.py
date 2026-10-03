from datetime import datetime, timezone
from urllib.parse import urlencode
import secrets
import httpx
from fastapi import Depends, FastAPI, HTTPException, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from itsdangerous import BadSignature, URLSafeTimedSerializer
from typing import Annotated
from pydantic import BaseModel, Field
from slowapi import Limiter
from slowapi.errors import RateLimitExceeded
from slowapi.middleware import SlowAPIMiddleware
from slowapi.util import get_remote_address
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from .config import settings
from .db import get_session
from .models import Announcement, AuditLog, Blacklist, DiscordRole, Loa, ManagedAction, Member, Rank, Setting, Wheel

cfg = settings(); serializer = URLSafeTimedSerializer(cfg.session_secret, salt="phoenix-session")
def rate_limit_key(request: Request) -> str:
    """Rate-limit authenticated staff by Discord ID, public traffic by IP."""
    raw=request.cookies.get("phoenix_session")
    try:
        user=serializer.loads(raw,max_age=28800) if raw else None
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
app.add_exception_handler(RateLimitExceeded, lambda request, exc: Response("Rate limit exceeded", 429))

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
class AnnouncementPayload(BaseModel):
    title: str = Field(min_length=3, max_length=200)
    body: str = Field(min_length=3, max_length=10000)
    published: bool = False
class ReasonUpdate(BaseModel):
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

async def add_audit(db: AsyncSession, action: str, actor_id: int, target_id: int | None = None, old=None, new=None, reason: str | None = None) -> AuditLog:
    row=AuditLog(action=action,actor_id=actor_id,target_id=target_id,old_value=old,new_value=new,reason=reason)
    db.add(row)
    await db.flush()
    return row

async def current_user(request: Request, db: AsyncSession = Depends(get_session)) -> dict:
    raw = request.cookies.get("phoenix_session")
    try: user = serializer.loads(raw, max_age=28800) if raw else None
    except BadSignature: user = None
    if not user: raise HTTPException(401, "Login required")
    ranks = (await db.scalars(select(Rank).where(Rank.active.is_(True), Rank.discord_role_id.in_(user["roles"])))).all()
    highest = max(ranks, key=lambda r: r.position, default=None)
    if not highest or not highest.staff_access: raise HTTPException(403, "Phoenix Order staff access required")
    return {**user, "rank_position": highest.position, "permissions": set(highest.permissions or [])}

def require(permission: str):
    async def checker(user: dict = Depends(current_user)):
        granted=user["permissions"]
        implied=(permission=="loa.read" and "loa.manage" in granted)
        if "admin" not in granted and permission not in granted and not implied: raise HTTPException(403, "Insufficient permission")
        return user
    return checker

@app.get("/api/health")
async def health(): return {"status":"ok"}

@app.get("/api/auth/login")
async def login():
    query = urlencode({"client_id":cfg.discord_client_id,"redirect_uri":cfg.discord_redirect_uri,"response_type":"code","scope":"identify guilds.members.read"})
    return {"url": f"https://discord.com/oauth2/authorize?{query}"}

@app.get("/api/auth/callback")
@limiter.limit("10/minute")
async def callback(request: Request, code: str, db: AsyncSession = Depends(get_session)):
    async with httpx.AsyncClient(timeout=10) as client:
        token = await client.post("https://discord.com/api/oauth2/token", data={"client_id":cfg.discord_client_id,"client_secret":cfg.discord_client_secret,"grant_type":"authorization_code","code":code,"redirect_uri":cfg.discord_redirect_uri})
        token.raise_for_status(); access = token.json()["access_token"]
        headers={"Authorization":f"Bearer {access}"}
        identity=(await client.get("https://discord.com/api/users/@me",headers=headers)).json()
        member_response=await client.get(f"https://discord.com/api/users/@me/guilds/{cfg.discord_guild_id}/member",headers=headers)
    if member_response.status_code != 200: raise HTTPException(403,"You must be in The Phoenix Order Discord server")
    roles=[int(r) for r in member_response.json().get("roles",[])]
    member=await db.get(Member,int(identity["id"]))
    if not member: raise HTTPException(403,"Your membership has not synchronized yet; please retry shortly.")
    response=Response(status_code=302,headers={"Location":cfg.public_app_url+"/command-center"})
    response.set_cookie("phoenix_session",serializer.dumps({"id":int(identity["id"]),"roles":roles}),httponly=True,secure=cfg.cookie_secure,samesite="lax",max_age=28800,path="/")
    return response

@app.post("/api/auth/logout")
async def logout():
    response=Response(status_code=204); response.delete_cookie("phoenix_session",path="/"); return response

@app.get("/api/me")
async def me(user: dict=Depends(current_user)): return {"discord_id":str(user["id"]),"permissions":list(user["permissions"]),"rank_position":user["rank_position"]}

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
        result.append({"discord_id":str(m.discord_id),"username":m.username,"display_name":m.display_name,"avatar_url":m.avatar_url,"roles":[str(x) for x in (m.discord_roles or [])],"joined_at":m.joined_at,"online":m.is_online,"steam_id64":m.steam_id64,"rank":{"role_id":str(current.discord_role_id),"name":current.name,"position":current.position} if current else None,"loa":is_loa,"blacklisted":is_blacklisted})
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
    return {"member":{"discord_id":str(m.discord_id),"username":m.username,"display_name":m.display_name,"avatar_url":m.avatar_url,"roles":[str(x) for x in (m.discord_roles or [])],"joined_at":m.joined_at,"steam_id64":m.steam_id64,"rank":{"name":current.name,"role_id":str(current.discord_role_id)} if current else None},"loas":[{"reason":x.reason,"starts_at":x.starts_at,"ends_at":x.ends_at,"active":x.active} for x in loas],"blacklists":[{"id":x.public_id,"reason":x.reason,"active":x.active,"steam":x.steam_snapshot,"at":x.created_at} for x in steam_blacklists],"history":[{"action":x.action,"reason":x.reason,"at":x.created_at,"old":x.old_value,"new":x.new_value} for x in logs]}

async def rank_action(action:str,target_id:int,data:RankAction,user:dict,db:AsyncSession):
    if target_id==user["id"]: raise HTTPException(400,"You cannot change your own rank")
    desired=(await db.scalar(select(Rank).where(Rank.discord_role_id==data.new_rank_role_id,Rank.active.is_(True))))
    target=await db.get(Member,target_id)
    if not desired or not target: raise HTTPException(404,"Rank or member not found")
    current=(await db.scalars(select(Rank).where(Rank.discord_role_id.in_(target.discord_roles),Rank.active.is_(True)))).all()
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
    return [{"role_id":str(r.discord_role_id),"name":r.name,"position":r.position,"staff_access":r.staff_access,"permissions":r.permissions,"active":r.active} for r in rows]

@app.get("/api/discord-roles")
async def discord_roles(user:dict=Depends(require("admin")),db:AsyncSession=Depends(get_session)):
    rows=(await db.scalars(select(DiscordRole).order_by(DiscordRole.position.desc()))).all()
    rank_ids=set((await db.scalars(select(Rank.discord_role_id).where(Rank.active.is_(True)))).all())
    return [{"role_id":str(r.discord_role_id),"name":r.name,"position":r.position,"color":r.color,"managed":r.managed,"is_rank":r.discord_role_id in rank_ids} for r in rows]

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
    return [{"id":r.reference,"action":r.action,"actor_id":str(r.actor_id) if r.actor_id else None,"target_id":str(r.target_id) if r.target_id else None,"old":r.old_value,"new":r.new_value,"reason":r.reason,"at":r.created_at,"discord_status":r.discord_status,"discord_error":r.discord_error} for r in rows]

@app.get("/api/blacklists")
async def blacklists(q:str="",user:dict=Depends(require("blacklist.manage")),db:AsyncSession=Depends(get_session)):
    query=select(Blacklist).order_by(Blacklist.created_at.desc())
    if q: query=query.where(Blacklist.steam_id64.ilike(f"%{q[:100]}%"))
    rows=(await db.scalars(query.limit(250))).all()
    return [{"id":r.public_id,"steam_id64":r.steam_id64,"in_game_name":r.in_game_name,"reason":r.reason,"active":r.active,"steam":r.steam_snapshot,"created_at":r.created_at,"created_by":str(r.created_by)} for r in rows]

@app.get("/api/loas")
async def loas(user:dict=Depends(require("loa.read")),db:AsyncSession=Depends(get_session)):
    rows=(await db.scalars(select(Loa).order_by(Loa.ends_at.desc()).limit(250))).all()
    people=(await db.scalars(select(Member).where(Member.discord_id.in_({r.member_id for r in rows})))).all() if rows else []
    names={m.discord_id:{"display_name":m.display_name,"username":m.username,"avatar_url":m.avatar_url} for m in people}
    return [{"id":r.id,"reference":f"PO-LOA-{r.id:06d}","member_id":str(r.member_id),"member":names.get(r.member_id),"reason":r.reason,"starts_at":r.starts_at,"ends_at":r.ends_at,"active":r.active} for r in rows]

@app.get("/api/announcements")
async def announcements(db:AsyncSession=Depends(get_session)):
    rows=(await db.scalars(select(Announcement).where(Announcement.published.is_(True)).order_by(Announcement.published_at.desc()))).all()
    return [{"id":r.id,"title":r.title,"body":r.body,"published_at":r.published_at} for r in rows]

@app.post("/api/announcements")
async def create_announcement(data:AnnouncementPayload,user:dict=Depends(require("admin")),db:AsyncSession=Depends(get_session)):
    row=Announcement(title=data.title,body=data.body,published=data.published,author_id=user["id"],published_at=datetime.now(timezone.utc) if data.published else None)
    db.add(row); audit=await add_audit(db,"announcement_created",user["id"],new={"title":data.title,"published":data.published},reason="Announcement created"); await db.commit(); await db.refresh(row); return {"id":row.id,"audit_id":audit.reference}

@app.patch("/api/announcements/{announcement_id}")
async def update_announcement(announcement_id:int,data:AnnouncementPayload,user:dict=Depends(require("admin")),db:AsyncSession=Depends(get_session)):
    row=await db.get(Announcement,announcement_id)
    if not row: raise HTTPException(404,"Announcement not found")
    row.title,row.body,row.published=data.title,data.body,data.published
    if data.published and not row.published_at: row.published_at=datetime.now(timezone.utc)
    audit=await add_audit(db,"announcement_updated",user["id"],new={"id":row.id,"published":row.published},reason="Announcement edited"); await db.commit(); return {"ok":True,"audit_id":audit.reference}

@app.get("/api/admin/announcements")
async def admin_announcements(user:dict=Depends(require("admin")),db:AsyncSession=Depends(get_session)):
    rows=(await db.scalars(select(Announcement).order_by(Announcement.id.desc()))).all()
    return [{"id":r.id,"title":r.title,"body":r.body,"published":r.published,"published_at":r.published_at} for r in rows]

@app.delete("/api/announcements/{announcement_id}",status_code=200)
async def delete_announcement(announcement_id:int,user:dict=Depends(require("admin")),db:AsyncSession=Depends(get_session)):
    row=await db.get(Announcement,announcement_id)
    if not row: raise HTTPException(404,"Announcement not found")
    old={"id":row.id,"title":row.title,"published":row.published}; await db.delete(row); audit=await add_audit(db,"announcement_deleted",user["id"],old=old,reason="Announcement deleted"); await db.commit(); return {"audit_id":audit.reference}


def wheel_payload(row: Wheel) -> dict:
    return {"id":row.id,"title":row.title,"names":row.names,"source":row.source,"created_by":str(row.created_by) if row.created_by else None,"created_at":row.created_at}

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
    row=Wheel(id=secrets.token_urlsafe(6),title=data.title,names=data.names,source="website",created_by=user["id"])
    db.add(row); await db.commit(); await db.refresh(row); return wheel_payload(row)

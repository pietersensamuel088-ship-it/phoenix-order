from datetime import datetime, timezone
from urllib.parse import urlencode
import httpx
from fastapi import Depends, FastAPI, HTTPException, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from itsdangerous import BadSignature, URLSafeTimedSerializer
from pydantic import BaseModel, Field
from slowapi import Limiter
from slowapi.errors import RateLimitExceeded
from slowapi.middleware import SlowAPIMiddleware
from slowapi.util import get_remote_address
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from .config import settings
from .db import get_session
from .models import Announcement, AuditLog, Blacklist, Loa, ManagedAction, Member, Rank

cfg = settings(); serializer = URLSafeTimedSerializer(cfg.session_secret, salt="phoenix-session")
limiter = Limiter(key_func=get_remote_address)
app = FastAPI(title="Phoenix Order API", version="1.0.0", docs_url="/api/docs", openapi_url="/api/openapi.json")
app.add_middleware(SlowAPIMiddleware)
app.add_middleware(CORSMiddleware, allow_origins=[cfg.frontend_origin], allow_credentials=True, allow_methods=["GET","POST","PUT","PATCH"], allow_headers=["Content-Type"])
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
        if "admin" not in user["permissions"] and permission not in user["permissions"]: raise HTTPException(403, "Insufficient permission")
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
    response=Response(status_code=302,headers={"Location":cfg.public_app_url+"/dashboard"})
    response.set_cookie("phoenix_session",serializer.dumps({"id":int(identity["id"]),"roles":roles}),httponly=True,secure=cfg.cookie_secure,samesite="lax",max_age=28800,path="/")
    return response

@app.post("/api/auth/logout")
async def logout():
    response=Response(status_code=204); response.delete_cookie("phoenix_session",path="/"); return response

@app.get("/api/me")
async def me(user: dict=Depends(current_user)): return {"discord_id":user["id"],"permissions":list(user["permissions"]),"rank_position":user["rank_position"]}

@app.get("/api/public/members")
async def public_members(q: str="", rank: int|None=None, db: AsyncSession=Depends(get_session)):
    query=select(Member).where(Member.left_at.is_(None))
    if q: query=query.where(Member.display_name.ilike(f"%{q[:100]}%"))
    rows=(await db.scalars(query.order_by(Member.display_name).limit(100))).all()
    return [{"discord_id":m.discord_id,"display_name":m.display_name,"avatar_url":m.avatar_url,"roles":m.discord_roles} for m in rows]

@app.get("/api/members")
async def members(q: str="", status: str="", user:dict=Depends(require("members.read")), db:AsyncSession=Depends(get_session)):
    query=select(Member).where(Member.left_at.is_(None))
    if q: query=query.where((Member.display_name.ilike(f"%{q[:100]}%")) | (Member.username.ilike(f"%{q[:100]}%")))
    rows=(await db.scalars(query.order_by(Member.display_name).limit(250))).all()
    return [{"discord_id":m.discord_id,"username":m.username,"display_name":m.display_name,"avatar_url":m.avatar_url,"roles":m.discord_roles,"joined_at":m.joined_at,"online":m.is_online,"steam_id64":m.steam_id64} for m in rows]

@app.get("/api/members/{discord_id}")
async def member_profile(discord_id:int,user:dict=Depends(require("members.read")),db:AsyncSession=Depends(get_session)):
    m=await db.get(Member,discord_id)
    if not m: raise HTTPException(404,"Member not found")
    logs=(await db.scalars(select(AuditLog).where(AuditLog.target_id==discord_id).order_by(AuditLog.created_at.desc()).limit(100))).all()
    return {"member":{"discord_id":m.discord_id,"username":m.username,"display_name":m.display_name,"avatar_url":m.avatar_url,"roles":m.discord_roles,"joined_at":m.joined_at,"steam_id64":m.steam_id64},"history":[{"action":x.action,"reason":x.reason,"at":x.created_at,"old":x.old_value,"new":x.new_value} for x in logs]}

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
async def promote(discord_id:int,data:RankAction,user:dict=Depends(require("members.rank")),db:AsyncSession=Depends(get_session)): return await rank_action("promote",discord_id,data,user,db)
@app.post("/api/members/{discord_id}/demote",status_code=202)
async def demote(discord_id:int,data:RankAction,user:dict=Depends(require("members.rank")),db:AsyncSession=Depends(get_session)): return await rank_action("demote",discord_id,data,user,db)

@app.post("/api/blacklists",status_code=202)
async def blacklist(data:BlacklistRequest,user:dict=Depends(require("blacklist.manage")),db:AsyncSession=Depends(get_session)):
    db.add(ManagedAction(action="blacklist",actor_id=user["id"],target_id=None,payload=data.model_dump()))
    await db.commit(); return {"accepted":True}

@app.get("/api/dashboard")
async def dashboard(user:dict=Depends(current_user),db:AsyncSession=Depends(get_session)):
    return {"members":await db.scalar(select(func.count()).select_from(Member).where(Member.left_at.is_(None))),"active_loas":await db.scalar(select(func.count()).select_from(Loa).where(Loa.active.is_(True))),"active_blacklists":await db.scalar(select(func.count()).select_from(Blacklist).where(Blacklist.active.is_(True))),"pending_actions":await db.scalar(select(func.count()).select_from(ManagedAction).where(ManagedAction.status=="pending"))}

@app.get("/api/ranks")
async def ranks(user:dict=Depends(current_user),db:AsyncSession=Depends(get_session)):
    rows=(await db.scalars(select(Rank).order_by(Rank.position.desc()))).all()
    return [{"role_id":r.discord_role_id,"name":r.name,"position":r.position,"staff_access":r.staff_access,"permissions":r.permissions,"active":r.active} for r in rows]

@app.put("/api/ranks/{role_id}")
async def upsert_rank(role_id:int,data:RankPayload,user:dict=Depends(require("admin")),db:AsyncSession=Depends(get_session)):
    if role_id != data.discord_role_id: raise HTTPException(400,"Role ID does not match request path")
    rank=await db.scalar(select(Rank).where(Rank.discord_role_id==role_id))
    duplicate=await db.scalar(select(Rank).where(Rank.position==data.position,Rank.discord_role_id!=role_id))
    if duplicate: raise HTTPException(409,"Rank position is already in use")
    if not rank: rank=Rank(**data.model_dump()); db.add(rank)
    else:
        for key,value in data.model_dump().items(): setattr(rank,key,value)
    db.add(AuditLog(action="rank_configured",actor_id=user["id"],target_id=None,old_value=None,new_value=data.model_dump(),reason=None))
    await db.commit(); return {"ok":True}

@app.get("/api/audit-logs")
async def audit_logs(limit:int=100,user:dict=Depends(require("audit.read")),db:AsyncSession=Depends(get_session)):
    rows=(await db.scalars(select(AuditLog).order_by(AuditLog.created_at.desc()).limit(min(max(limit,1),250)))).all()
    return [{"action":r.action,"actor_id":r.actor_id,"target_id":r.target_id,"old":r.old_value,"new":r.new_value,"reason":r.reason,"at":r.created_at} for r in rows]

@app.get("/api/blacklists")
async def blacklists(q:str="",user:dict=Depends(require("blacklist.manage")),db:AsyncSession=Depends(get_session)):
    query=select(Blacklist).order_by(Blacklist.created_at.desc())
    if q: query=query.where(Blacklist.steam_id64.ilike(f"%{q[:100]}%"))
    rows=(await db.scalars(query.limit(250))).all()
    return [{"id":r.public_id,"steam_id64":r.steam_id64,"in_game_name":r.in_game_name,"reason":r.reason,"active":r.active,"steam":r.steam_snapshot,"created_at":r.created_at} for r in rows]

@app.get("/api/loas")
async def loas(user:dict=Depends(require("loa.read")),db:AsyncSession=Depends(get_session)):
    rows=(await db.scalars(select(Loa).order_by(Loa.ends_at.desc()).limit(250))).all()
    return [{"id":r.id,"member_id":r.member_id,"reason":r.reason,"starts_at":r.starts_at,"ends_at":r.ends_at,"active":r.active} for r in rows]

@app.get("/api/announcements")
async def announcements(db:AsyncSession=Depends(get_session)):
    rows=(await db.scalars(select(Announcement).where(Announcement.published.is_(True)).order_by(Announcement.published_at.desc()))).all()
    return [{"id":r.id,"title":r.title,"body":r.body,"published_at":r.published_at} for r in rows]

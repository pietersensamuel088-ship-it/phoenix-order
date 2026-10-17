import enum
from datetime import date, datetime
from sqlalchemy import BigInteger, Boolean, Date, DateTime, ForeignKey, Integer, JSON, LargeBinary, String, Text, UniqueConstraint, false, func, true
from sqlalchemy.orm import DeclarativeBase, Mapped, deferred, mapped_column


class Base(DeclarativeBase): pass


class ActionStatus(str, enum.Enum): pending="pending"; processing="processing"; completed="completed"; failed="failed"


class Member(Base):
    __tablename__ = "members"
    discord_id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    username: Mapped[str] = mapped_column(String(100))
    display_name: Mapped[str] = mapped_column(String(100))
    avatar_url: Mapped[str | None] = mapped_column(Text)
    joined_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    left_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    is_online: Mapped[bool | None] = mapped_column(Boolean)
    status: Mapped[str | None] = mapped_column(String(16))  # online, idle, dnd, offline
    discord_roles: Mapped[list] = mapped_column(JSON, default=list)
    steam_id64: Mapped[str | None] = mapped_column(String(17), index=True)
    game_name: Mapped[str | None] = mapped_column(String(100))  # in-game (RP) name, set on Member Panel → Game Alerts
    console_token_hash: Mapped[str | None] = mapped_column(String(64), unique=True, index=True)  # sha256 of the tray app's pairing token
    console_token_created_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    last_seen_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))  # tray heartbeat; kept after token revoke (history)
    last_state: Mapped[str | None] = mapped_column(String(20))
    gmod_running: Mapped[bool | None] = mapped_column(Boolean)
    app_version: Mapped[str | None] = mapped_column(String(50))
    last_test_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    last_ingest_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))  # when tray last sent console lines
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class Rank(Base):
    __tablename__ = "ranks"
    id: Mapped[int] = mapped_column(primary_key=True)
    discord_role_id: Mapped[int] = mapped_column(BigInteger, unique=True)
    name: Mapped[str] = mapped_column(String(100))
    position: Mapped[int] = mapped_column(Integer, unique=True)  # higher = more authority
    staff_access: Mapped[bool] = mapped_column(Boolean, default=False)
    permissions: Mapped[list] = mapped_column(JSON, default=list)
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    auto: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")  # synced from a 『<roman> role name


class DiscordRole(Base):
    __tablename__ = "discord_roles"
    discord_role_id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    name: Mapped[str] = mapped_column(String(100))
    position: Mapped[int] = mapped_column(Integer)
    color: Mapped[int] = mapped_column(Integer, default=0)
    managed: Mapped[bool] = mapped_column(Boolean, default=False)
    permissions: Mapped[int] = mapped_column(BigInteger, default=0, server_default="0")  # Discord permission bits
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class Loa(Base):
    __tablename__ = "loas"
    id: Mapped[int] = mapped_column(primary_key=True)
    member_id: Mapped[int] = mapped_column(BigInteger, ForeignKey("members.discord_id"), index=True)
    reason: Mapped[str] = mapped_column(Text)
    starts_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    ends_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    channel_id: Mapped[int | None] = mapped_column(BigInteger)
    message_id: Mapped[int | None] = mapped_column(BigInteger)


class TempPartyGrant(Base):
    __tablename__ = "temp_party_grants"
    id: Mapped[int] = mapped_column(primary_key=True)
    member_id: Mapped[int] = mapped_column(BigInteger, ForeignKey("members.discord_id"), index=True)
    reason: Mapped[str] = mapped_column(Text)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    granted_by: Mapped[int] = mapped_column(BigInteger)
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    ended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    ended_by: Mapped[int | None] = mapped_column(BigInteger)


class Blacklist(Base):
    __tablename__ = "blacklists"
    id: Mapped[int] = mapped_column(primary_key=True)
    public_id: Mapped[str] = mapped_column(String(20), unique=True)
    steam_id64: Mapped[str] = mapped_column(String(17), index=True)
    in_game_name: Mapped[str | None] = mapped_column(String(100))
    steam_snapshot: Mapped[dict] = mapped_column(JSON, default=dict)
    reason: Mapped[str] = mapped_column(Text)
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_by: Mapped[int] = mapped_column(BigInteger)
    removed_by: Mapped[int | None] = mapped_column(BigInteger)
    removed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    channel_id: Mapped[int | None] = mapped_column(BigInteger)
    message_id: Mapped[int | None] = mapped_column(BigInteger)


class AuditLog(Base):
    __tablename__ = "audit_logs"
    id: Mapped[int] = mapped_column(primary_key=True)
    action: Mapped[str] = mapped_column(String(64), index=True)
    actor_id: Mapped[int | None] = mapped_column(BigInteger, index=True)
    target_id: Mapped[int | None] = mapped_column(BigInteger, index=True)
    old_value: Mapped[dict | None] = mapped_column(JSON)
    new_value: Mapped[dict | None] = mapped_column(JSON)
    reason: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)
    discord_status: Mapped[str] = mapped_column(String(20), default="pending", server_default="pending", index=True)
    discord_attempts: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    discord_error: Mapped[str | None] = mapped_column(Text)
    discord_message_id: Mapped[int | None] = mapped_column(BigInteger)

    @property
    def reference(self) -> str:
        return f"PO-AUD-{self.id:06d}"


class ManagedAction(Base):
    __tablename__ = "managed_actions"
    id: Mapped[int] = mapped_column(primary_key=True)
    action: Mapped[str] = mapped_column(String(32), index=True)
    actor_id: Mapped[int] = mapped_column(BigInteger)
    target_id: Mapped[int | None] = mapped_column(BigInteger)
    payload: Mapped[dict] = mapped_column(JSON, default=dict)
    status: Mapped[ActionStatus] = mapped_column(default=ActionStatus.pending)
    error: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class Announcement(Base):
    __tablename__ = "announcements"
    id: Mapped[int] = mapped_column(primary_key=True)
    title: Mapped[str] = mapped_column(String(200))
    body: Mapped[str] = mapped_column(Text)
    published: Mapped[bool] = mapped_column(Boolean, default=False)
    kind: Mapped[str] = mapped_column(String(20), default="general", server_default="general")  # general | meeting
    details: Mapped[dict | None] = mapped_column(JSON)  # structured meeting notes, re-editable
    discord_posts: Mapped[dict | None] = mapped_column(JSON)  # {channel_key: {channel_id, message_ids}} so edits update the same messages
    mentions: Mapped[dict | None] = mapped_column(JSON)  # who to ping when posted: {everyone, here, roles: [ids], users: [ids]}
    author_id: Mapped[int] = mapped_column(BigInteger)
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class Setting(Base):
    __tablename__ = "settings"
    key: Mapped[str] = mapped_column(String(100), primary_key=True)
    value: Mapped[dict] = mapped_column(JSON, default=dict)


class Wheel(Base):
    """A saved giveaway wheel; the bot's /spin links point at /wheel/<id>."""
    __tablename__ = "wheels"
    id: Mapped[str] = mapped_column(String(16), primary_key=True)
    title: Mapped[str] = mapped_column(String(200))
    names: Mapped[list] = mapped_column(JSON, default=list)
    source: Mapped[str] = mapped_column(String(32), default="website")
    winners: Mapped[list] = mapped_column(JSON, default=list, server_default="[]")
    prize: Mapped[str | None] = mapped_column(String(200))  # what the giveaway is for, e.g. "$50M" or a weapon
    # Optional screenshot of the prize. Deferred so wheel lists never load the image bytes.
    image: Mapped[bytes | None] = deferred(mapped_column(LargeBinary))
    image_type: Mapped[str | None] = mapped_column(String(32))
    image_version: Mapped[str | None] = mapped_column(String(16))  # changes on every upload, busts browser caches
    created_by: Mapped[int | None] = mapped_column(BigInteger)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)


class Ticket(Base):
    __tablename__ = "tickets"
    id: Mapped[int] = mapped_column(primary_key=True)
    category: Mapped[str] = mapped_column(String(50), index=True)  # report_player, report_officer, anonymous, general_ticket, suggestion, custom_request
    title: Mapped[str] = mapped_column(String(200))
    description: Mapped[str] = mapped_column(Text)
    target_name: Mapped[str | None] = mapped_column(String(100))
    target_id: Mapped[str | None] = mapped_column(String(50))
    is_anonymous: Mapped[bool] = mapped_column(Boolean, default=False)
    author_id: Mapped[int] = mapped_column(BigInteger, index=True)
    status: Mapped[str] = mapped_column(String(20), default="open", server_default="open", index=True)  # open, in_progress, resolved, closed
    staff_notes: Mapped[str | None] = mapped_column(Text)
    messages: Mapped[list] = mapped_column(JSON, default=list, server_default="[]")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class MeetingForm(Base):
    """A member's pre-meeting form for one weekly meeting (one per member per meeting)."""
    __tablename__ = "meeting_forms"
    __table_args__ = (UniqueConstraint("meeting_date", "member_id", name="uq_meeting_form_member"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    meeting_date: Mapped[date] = mapped_column(Date, index=True)
    member_id: Mapped[int] = mapped_column(BigInteger, index=True)
    attendance: Mapped[str] = mapped_column(String(10))  # yes | maybe | no
    absence_reason: Mapped[str | None] = mapped_column(Text)
    topics: Mapped[str | None] = mapped_column(Text)  # anything they want to bring up
    suggestions: Mapped[str | None] = mapped_column(Text)
    concerns: Mapped[str | None] = mapped_column(Text)  # issues or complaints, staff only
    shoutouts: Mapped[str | None] = mapped_column(Text)  # members who deserve recognition
    status: Mapped[str] = mapped_column(String(10), default="pending", server_default="pending", index=True)  # pending | approved | rejected
    staff_note: Mapped[str | None] = mapped_column(Text)
    reviewed_by: Mapped[int | None] = mapped_column(BigInteger)
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class CustomMeeting(Base):
    """One-off meeting created by staff; the bot DMs a reminder once."""
    __tablename__ = "custom_meetings"
    id: Mapped[int] = mapped_column(primary_key=True)
    title: Mapped[str] = mapped_column(String(200))
    scheduled_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    audience: Mapped[str] = mapped_column(String(10))  # everyone | officers
    created_by: Mapped[int] = mapped_column(BigInteger)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    reminder_sent: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")


class GameAlert(Base):
    """An in-game event reported by members (see game_alerts.py); the bot posts each one to Discord once."""
    __tablename__ = "game_alerts"
    id: Mapped[int] = mapped_column(primary_key=True)
    kind: Mapped[str] = mapped_column(String(16), index=True)  # scanner | territory | payout
    dedup_key: Mapped[str] = mapped_column(String(250), index=True)
    details: Mapped[dict] = mapped_column(JSON, default=dict)
    reporter_id: Mapped[int] = mapped_column(BigInteger)
    reporters: Mapped[list] = mapped_column(JSON, default=list)  # everyone who saw it, first reporter included
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    attempts: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    posted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    channel_id: Mapped[int | None] = mapped_column(BigInteger)
    message_id: Mapped[int | None] = mapped_column(BigInteger)
    error: Mapped[str | None] = mapped_column(Text)


class EventLog(Base):
    """A line of a live in-game event (start, join, lock, leave, end) from the console ingest; see game_alerts.event_sessions."""
    __tablename__ = "event_log"
    id: Mapped[int] = mapped_column(primary_key=True)
    kind: Mapped[str] = mapped_column(String(20))
    event_name: Mapped[str | None] = mapped_column(String(100))
    player: Mapped[str | None] = mapped_column(String(100))
    dedup_key: Mapped[str] = mapped_column(String(200), index=True)
    at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    reporter_id: Mapped[int] = mapped_column(BigInteger)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class PayoutRound(Base):
    """A payout round tracks withdrawals and payments for one collection session."""
    __tablename__ = "payout_rounds"
    id: Mapped[int] = mapped_column(primary_key=True)
    member_id: Mapped[int] = mapped_column(BigInteger, ForeignKey("members.discord_id"), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    closed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    tax_rate: Mapped[int] = mapped_column(Integer, default=0)
    share: Mapped[bool] = mapped_column(Boolean, default=True, server_default=true())  # post a matched payment to Discord
    copied_amount: Mapped[int | None] = mapped_column(Integer)  # the /give amount copied to clipboard
    re_read_requested_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))  # when tray was asked to re-read entire log
    last_ignored_payment: Mapped[str | None] = mapped_column(Text)  # JSON list (newest last, max 20): payments that were not recorded and why; the browser matches them to who is owed
    report_message_id: Mapped[int | None] = mapped_column(BigInteger)  # the one Discord message of this round's payout report, edited in place
    report_dirty: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false())  # an entry changed since the bot last wrote the report


class PayoutWithdrawal(Base):
    """A withdrawal from printer or bot in a payout round."""
    __tablename__ = "payout_withdrawals"
    id: Mapped[int] = mapped_column(primary_key=True)
    round_id: Mapped[int] = mapped_column(Integer, ForeignKey("payout_rounds.id"), index=True)
    source: Mapped[str] = mapped_column(String(16))  # 'printer' or 'bot'
    amount: Mapped[int] = mapped_column(Integer)
    withdrawn_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    settled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))  # set when a matching payment closed this collection


class PayoutPayment(Base):
    """A payment matched to the copied /give amount in a payout round."""
    __tablename__ = "payout_payments"
    id: Mapped[int] = mapped_column(primary_key=True)
    round_id: Mapped[int] = mapped_column(Integer, ForeignKey("payout_rounds.id"), index=True)
    payer_name: Mapped[str] = mapped_column(String(100))
    amount: Mapped[int] = mapped_column(Integer)
    matched_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    tax: Mapped[int] = mapped_column(Integer, default=0, server_default="0")  # the round's tax rate when matched
    kind: Mapped[str] = mapped_column(String(8), default="paid", server_default="paid")  # paid | partial | iou (iou is not money paid)


class DiscordTicket(Base):
    """A Discord channel ticket created from the /ticket panel dropdown."""
    __tablename__ = "discord_tickets"
    id: Mapped[int] = mapped_column(primary_key=True)
    ticket_number: Mapped[int] = mapped_column(Integer, unique=True, index=True)
    ticket_code: Mapped[str] = mapped_column(String(64), unique=True, index=True)  # e.g. ticket-0001
    type_key: Mapped[str] = mapped_column(String(64), index=True)
    type_name: Mapped[str] = mapped_column(String(100))
    category_id: Mapped[int] = mapped_column(BigInteger)
    channel_id: Mapped[int | None] = mapped_column(BigInteger, unique=True, index=True)
    channel_name: Mapped[str] = mapped_column(String(120))
    control_message_id: Mapped[int | None] = mapped_column(BigInteger)
    close_message_id: Mapped[int | None] = mapped_column(BigInteger)
    creator_id: Mapped[int] = mapped_column(BigInteger, index=True)
    creator_name: Mapped[str] = mapped_column(String(120))
    creator_avatar: Mapped[str | None] = mapped_column(String(500))
    claimed_by_id: Mapped[int | None] = mapped_column(BigInteger, index=True)
    claimed_by_name: Mapped[str | None] = mapped_column(String(120))
    claimed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    priority: Mapped[str] = mapped_column(String(20), default="Medium", server_default="Medium", index=True)
    status: Mapped[str] = mapped_column(String(20), default="open", server_default="open", index=True)  # open | close_pending | closed
    close_reason: Mapped[str | None] = mapped_column(Text)
    close_requested_by_id: Mapped[int | None] = mapped_column(BigInteger)
    close_requested_by_name: Mapped[str | None] = mapped_column(String(120))
    close_delay_key: Mapped[str | None] = mapped_column(String(16))
    close_delay_seconds: Mapped[int | None] = mapped_column(Integer)
    close_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), index=True)
    closed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), index=True)
    closed_by_id: Mapped[int | None] = mapped_column(BigInteger)
    closed_by_name: Mapped[str | None] = mapped_column(String(120))
    notes_thread_id: Mapped[int | None] = mapped_column(BigInteger)
    added_members: Mapped[list] = mapped_column(JSON, default=list, server_default="[]")
    history: Mapped[list] = mapped_column(JSON, default=list, server_default="[]")
    messages: Mapped[list] = mapped_column(JSON, default=list, server_default="[]")
    staff_notes_messages: Mapped[list] = mapped_column(JSON, default=list, server_default="[]")
    message_count: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    notes_count: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    transcript_saved: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false(), index=True)
    last_close_error: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class BaseCheck(Base):
    """Staff inspection of a player base or megabase against official server rules."""
    __tablename__ = "base_checks"
    id: Mapped[int] = mapped_column(primary_key=True)
    base_type: Mapped[str] = mapped_column(String(20), index=True)  # 'normal' | 'megabase'
    owner_name: Mapped[str | None] = mapped_column(String(120))
    steam_id64: Mapped[str | None] = mapped_column(String(17), index=True)
    reset_period: Mapped[str | None] = mapped_column(String(50), index=True)
    status: Mapped[str] = mapped_column(String(20), default="in_progress", server_default="in_progress", index=True)
    # status: 'in_progress' | 'issues_found' | 'awaiting_recheck' | 'passed'
    notes: Mapped[str | None] = mapped_column(Text)
    items: Mapped[list] = mapped_column(JSON, default=list, server_default="[]")
    recheck_history: Mapped[list] = mapped_column(JSON, default=list, server_default="[]")
    created_by_id: Mapped[int] = mapped_column(BigInteger, index=True)
    created_by_name: Mapped[str] = mapped_column(String(120))
    last_checked_by_id: Mapped[int | None] = mapped_column(BigInteger)
    last_checked_by_name: Mapped[str | None] = mapped_column(String(120))
    last_checked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class BaseCheckImage(Base):
    """Screenshot attached to a base check."""
    __tablename__ = "base_check_images"
    id: Mapped[int] = mapped_column(primary_key=True)
    check_id: Mapped[int] = mapped_column(Integer, ForeignKey("base_checks.id", ondelete="CASCADE"), index=True)
    filename: Mapped[str] = mapped_column(String(255))
    image: Mapped[bytes] = deferred(mapped_column(LargeBinary))
    image_type: Mapped[str] = mapped_column(String(32))
    byte_size: Mapped[int] = mapped_column(Integer)
    created_by_id: Mapped[int] = mapped_column(BigInteger)
    created_by_name: Mapped[str] = mapped_column(String(120))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)


class Player(Base):
    """Permanent player record indexed by in-game name observed in console logs."""
    __tablename__ = "player_records"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120), index=True)
    normalized_name: Mapped[str] = mapped_column(String(120), unique=True, index=True)
    first_seen_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)
    last_seen_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)
    join_count: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    leave_count: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    timeout_count: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    kill_count: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    death_count: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    suicide_count: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    job_change_count: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    last_job: Mapped[str | None] = mapped_column(String(100))
    last_session_status: Mapped[str] = mapped_column(String(20), default="unknown", server_default="unknown")  # 'online' | 'offline' | 'unknown'
    is_watchlisted: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false(), index=True)
    notes: Mapped[str | None] = mapped_column(Text)
    steam_id64: Mapped[str | None] = mapped_column(String(17), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class PlayerNameHistory(Base):
    """Explicitly confirmed RPName changes observed in console logs."""
    __tablename__ = "player_name_history"
    id: Mapped[int] = mapped_column(primary_key=True)
    player_id: Mapped[int] = mapped_column(Integer, ForeignKey("player_records.id", ondelete="CASCADE"), index=True)
    old_name: Mapped[str] = mapped_column(String(120), index=True)
    new_name: Mapped[str] = mapped_column(String(120), index=True)
    change_type: Mapped[str] = mapped_column(String(50), default="rpname_change", server_default="rpname_change")
    confidence: Mapped[str] = mapped_column(String(50), default="confirmed_by_log", server_default="confirmed_by_log")
    raw_line: Mapped[str] = mapped_column(Text)
    recorded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)


class PlayerEvent(Base):
    """Raw evidence of in-game player events extracted from console logs."""
    __tablename__ = "player_events"
    id: Mapped[int] = mapped_column(primary_key=True)
    player_id: Mapped[int | None] = mapped_column(Integer, ForeignKey("player_records.id", ondelete="SET NULL"), index=True)
    event_type: Mapped[str] = mapped_column(String(40), index=True)
    player_name: Mapped[str] = mapped_column(String(120), index=True)
    target_name: Mapped[str | None] = mapped_column(String(120), index=True)
    weapon: Mapped[str | None] = mapped_column(String(100))
    details: Mapped[dict] = mapped_column(JSON, default=dict, server_default="{}")
    raw_line: Mapped[str] = mapped_column(Text)
    fingerprint: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    event_timestamp: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    reporter_id: Mapped[int | None] = mapped_column(BigInteger, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)


class PlayerRelationship(Base):
    """Proposed, confirmed, or rejected identity links / aliases between player records."""
    __tablename__ = "player_relationships"
    id: Mapped[int] = mapped_column(primary_key=True)
    player_a_id: Mapped[int] = mapped_column(Integer, ForeignKey("player_records.id", ondelete="CASCADE"), index=True)
    player_b_id: Mapped[int] = mapped_column(Integer, ForeignKey("player_records.id", ondelete="CASCADE"), index=True)
    relationship_type: Mapped[str] = mapped_column(String(30), default="alias", server_default="alias")
    status: Mapped[str] = mapped_column(String(20), default="proposed", server_default="proposed", index=True)  # 'proposed' | 'confirmed' | 'rejected'
    confidence_score: Mapped[int] = mapped_column(Integer, default=50, server_default="50")
    evidence_notes: Mapped[str | None] = mapped_column(Text)
    created_by_id: Mapped[int] = mapped_column(BigInteger)
    created_by_name: Mapped[str] = mapped_column(String(120))
    reviewed_by_id: Mapped[int | None] = mapped_column(BigInteger)
    reviewed_by_name: Mapped[str | None] = mapped_column(String(120))
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class ConsoleImportLog(Base):
    """Audit log of historical console log imports."""
    __tablename__ = "console_imports"
    id: Mapped[int] = mapped_column(primary_key=True)
    filename: Mapped[str] = mapped_column(String(255))
    byte_size: Mapped[int] = mapped_column(Integer)
    lines_total: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    lines_processed: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    events_created: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    players_created: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    players_updated: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    duplicates_skipped: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    status: Mapped[str] = mapped_column(String(20), default="completed", server_default="completed", index=True)
    error_message: Mapped[str | None] = mapped_column(Text)
    imported_by_id: Mapped[int] = mapped_column(BigInteger)
    imported_by_name: Mapped[str] = mapped_column(String(120))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)


class GangTemplate(Base):
    """Template for gang base designs and catalog presets across map restarts."""
    __tablename__ = "gang_templates"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120), index=True)
    tag: Mapped[str | None] = mapped_column(String(60), index=True)
    description: Mapped[str | None] = mapped_column(Text)
    default_location: Mapped[str | None] = mapped_column(String(120))
    color: Mapped[str] = mapped_column(String(30), default="ember", server_default="ember")
    created_by_id: Mapped[int] = mapped_column(BigInteger, index=True)
    created_by_name: Mapped[str] = mapped_column(String(120))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class GangMegabase(Base):
    """A specific megabase build variant / layout under a gang template."""
    __tablename__ = "gang_megabases"
    id: Mapped[int] = mapped_column(primary_key=True)
    template_id: Mapped[int] = mapped_column(Integer, ForeignKey("gang_templates.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(String(120))
    location: Mapped[str | None] = mapped_column(String(120))
    builder_name: Mapped[str | None] = mapped_column(String(120))
    builder_steam_id: Mapped[str | None] = mapped_column(String(17), index=True)
    notes: Mapped[str | None] = mapped_column(Text)
    tags: Mapped[list] = mapped_column(JSON, default=list, server_default="[]")
    created_by_id: Mapped[int] = mapped_column(BigInteger, index=True)
    created_by_name: Mapped[str] = mapped_column(String(120))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class GangMegabaseImage(Base):
    """Photo (up to 12 max per megabase) attached to a gang megabase preset."""
    __tablename__ = "gang_megabase_images"
    id: Mapped[int] = mapped_column(primary_key=True)
    megabase_id: Mapped[int] = mapped_column(Integer, ForeignKey("gang_megabases.id", ondelete="CASCADE"), index=True)
    filename: Mapped[str] = mapped_column(String(255))
    caption: Mapped[str | None] = mapped_column(String(200))
    order_index: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    image: Mapped[bytes] = deferred(mapped_column(LargeBinary))
    image_type: Mapped[str] = mapped_column(String(32))
    byte_size: Mapped[int] = mapped_column(Integer)
    created_by_id: Mapped[int] = mapped_column(BigInteger)
    created_by_name: Mapped[str] = mapped_column(String(120))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)





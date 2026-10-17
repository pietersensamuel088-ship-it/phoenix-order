"""Permanent Player Database, In-Game Name Tracking & Staff Tools"""
from alembic import op
import sqlalchemy as sa

revision = "0031_player_database"
down_revision = "0030_base_checklists"
branch_labels = None
depends_on = None


def upgrade():
    inspector = sa.inspect(op.get_bind())
    existing_tables = inspector.get_table_names()

    # 1. player_records
    if "player_records" not in existing_tables:
        op.create_table(
            "player_records",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("name", sa.String(120), nullable=False),
            sa.Column("normalized_name", sa.String(120), nullable=False),
            sa.Column("first_seen_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
            sa.Column("last_seen_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
            sa.Column("join_count", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("leave_count", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("timeout_count", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("kill_count", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("death_count", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("suicide_count", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("job_change_count", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("last_job", sa.String(100), nullable=True),
            sa.Column("last_session_status", sa.String(20), nullable=False, server_default="unknown"),
            sa.Column("is_watchlisted", sa.Boolean(), nullable=False, server_default=sa.false()),
            sa.Column("notes", sa.Text(), nullable=True),
            sa.Column("steam_id64", sa.String(17), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        )
        op.create_index("ix_player_records_name", "player_records", ["name"])
        op.create_index("ix_player_records_normalized_name", "player_records", ["normalized_name"], unique=True)
        op.create_index("ix_player_records_first_seen_at", "player_records", ["first_seen_at"])
        op.create_index("ix_player_records_last_seen_at", "player_records", ["last_seen_at"])
        op.create_index("ix_player_records_is_watchlisted", "player_records", ["is_watchlisted"])
        op.create_index("ix_player_records_steam_id64", "player_records", ["steam_id64"])

    # 2. player_name_history
    if "player_name_history" not in existing_tables:
        op.create_table(
            "player_name_history",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("player_id", sa.Integer(), sa.ForeignKey("player_records.id", ondelete="CASCADE"), nullable=False),
            sa.Column("old_name", sa.String(120), nullable=False),
            sa.Column("new_name", sa.String(120), nullable=False),
            sa.Column("change_type", sa.String(50), nullable=False, server_default="rpname_change"),
            sa.Column("confidence", sa.String(50), nullable=False, server_default="confirmed_by_log"),
            sa.Column("raw_line", sa.Text(), nullable=False),
            sa.Column("recorded_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        )
        op.create_index("ix_player_name_history_player_id", "player_name_history", ["player_id"])
        op.create_index("ix_player_name_history_old_name", "player_name_history", ["old_name"])
        op.create_index("ix_player_name_history_new_name", "player_name_history", ["new_name"])
        op.create_index("ix_player_name_history_recorded_at", "player_name_history", ["recorded_at"])

    # 3. player_events
    if "player_events" not in existing_tables:
        op.create_table(
            "player_events",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("player_id", sa.Integer(), sa.ForeignKey("player_records.id", ondelete="SET NULL"), nullable=True),
            sa.Column("event_type", sa.String(40), nullable=False),
            sa.Column("player_name", sa.String(120), nullable=False),
            sa.Column("target_name", sa.String(120), nullable=True),
            sa.Column("weapon", sa.String(100), nullable=True),
            sa.Column("details", sa.JSON(), nullable=False, server_default="{}"),
            sa.Column("raw_line", sa.Text(), nullable=False),
            sa.Column("fingerprint", sa.String(64), nullable=False),
            sa.Column("event_timestamp", sa.DateTime(timezone=True), nullable=False),
            sa.Column("reporter_id", sa.BigInteger(), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        )
        op.create_index("ix_player_events_player_id", "player_events", ["player_id"])
        op.create_index("ix_player_events_event_type", "player_events", ["event_type"])
        op.create_index("ix_player_events_player_name", "player_events", ["player_name"])
        op.create_index("ix_player_events_target_name", "player_events", ["target_name"])
        op.create_index("ix_player_events_fingerprint", "player_events", ["fingerprint"], unique=True)
        op.create_index("ix_player_events_event_timestamp", "player_events", ["event_timestamp"])
        op.create_index("ix_player_events_reporter_id", "player_events", ["reporter_id"])
        op.create_index("ix_player_events_created_at", "player_events", ["created_at"])

    # 4. player_relationships
    if "player_relationships" not in existing_tables:
        op.create_table(
            "player_relationships",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("player_a_id", sa.Integer(), sa.ForeignKey("player_records.id", ondelete="CASCADE"), nullable=False),
            sa.Column("player_b_id", sa.Integer(), sa.ForeignKey("player_records.id", ondelete="CASCADE"), nullable=False),
            sa.Column("relationship_type", sa.String(30), nullable=False, server_default="alias"),
            sa.Column("status", sa.String(20), nullable=False, server_default="proposed"),
            sa.Column("confidence_score", sa.Integer(), nullable=False, server_default="50"),
            sa.Column("evidence_notes", sa.Text(), nullable=True),
            sa.Column("created_by_id", sa.BigInteger(), nullable=False),
            sa.Column("created_by_name", sa.String(120), nullable=False),
            sa.Column("reviewed_by_id", sa.BigInteger(), nullable=True),
            sa.Column("reviewed_by_name", sa.String(120), nullable=True),
            sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        )
        op.create_index("ix_player_relationships_player_a_id", "player_relationships", ["player_a_id"])
        op.create_index("ix_player_relationships_player_b_id", "player_relationships", ["player_b_id"])
        op.create_index("ix_player_relationships_status", "player_relationships", ["status"])
        op.create_index("ix_player_relationships_created_at", "player_relationships", ["created_at"])

    # 5. console_imports
    if "console_imports" not in existing_tables:
        op.create_table(
            "console_imports",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("filename", sa.String(255), nullable=False),
            sa.Column("byte_size", sa.Integer(), nullable=False),
            sa.Column("lines_total", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("lines_processed", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("events_created", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("players_created", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("players_updated", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("duplicates_skipped", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("status", sa.String(20), nullable=False, server_default="completed"),
            sa.Column("error_message", sa.Text(), nullable=True),
            sa.Column("imported_by_id", sa.BigInteger(), nullable=False),
            sa.Column("imported_by_name", sa.String(120), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        )
        op.create_index("ix_console_imports_status", "console_imports", ["status"])
        op.create_index("ix_console_imports_created_at", "console_imports", ["created_at"])


def downgrade():
    op.drop_table("console_imports")
    op.drop_table("player_relationships")
    op.drop_table("player_events")
    op.drop_table("player_name_history")
    op.drop_table("player_records")

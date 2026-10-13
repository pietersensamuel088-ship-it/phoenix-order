"""Discord ticket system: discord_tickets table"""
from alembic import op
import sqlalchemy as sa

revision = "0029_discord_tickets"
down_revision = "0028_ignored_payments_list"
branch_labels = None
depends_on = None


def upgrade():
    inspector = sa.inspect(op.get_bind())
    if "discord_tickets" in inspector.get_table_names():
        return
    op.create_table(
        "discord_tickets",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("ticket_number", sa.Integer(), nullable=False, unique=True),
        sa.Column("ticket_code", sa.String(64), nullable=False, unique=True),
        sa.Column("type_key", sa.String(64), nullable=False),
        sa.Column("type_name", sa.String(100), nullable=False),
        sa.Column("category_id", sa.BigInteger(), nullable=False),
        sa.Column("channel_id", sa.BigInteger(), nullable=True, unique=True),
        sa.Column("channel_name", sa.String(120), nullable=False),
        sa.Column("control_message_id", sa.BigInteger(), nullable=True),
        sa.Column("close_message_id", sa.BigInteger(), nullable=True),
        sa.Column("creator_id", sa.BigInteger(), nullable=False),
        sa.Column("creator_name", sa.String(120), nullable=False),
        sa.Column("creator_avatar", sa.String(500), nullable=True),
        sa.Column("claimed_by_id", sa.BigInteger(), nullable=True),
        sa.Column("claimed_by_name", sa.String(120), nullable=True),
        sa.Column("claimed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("priority", sa.String(20), nullable=False, server_default="Medium"),
        sa.Column("status", sa.String(20), nullable=False, server_default="open"),
        sa.Column("close_reason", sa.Text(), nullable=True),
        sa.Column("close_requested_by_id", sa.BigInteger(), nullable=True),
        sa.Column("close_requested_by_name", sa.String(120), nullable=True),
        sa.Column("close_delay_key", sa.String(16), nullable=True),
        sa.Column("close_delay_seconds", sa.Integer(), nullable=True),
        sa.Column("close_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("closed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("closed_by_id", sa.BigInteger(), nullable=True),
        sa.Column("closed_by_name", sa.String(120), nullable=True),
        sa.Column("notes_thread_id", sa.BigInteger(), nullable=True),
        sa.Column("added_members", sa.JSON(), nullable=False, server_default="[]"),
        sa.Column("history", sa.JSON(), nullable=False, server_default="[]"),
        sa.Column("messages", sa.JSON(), nullable=False, server_default="[]"),
        sa.Column("staff_notes_messages", sa.JSON(), nullable=False, server_default="[]"),
        sa.Column("message_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("notes_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("transcript_saved", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("last_close_error", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    )
    op.create_index("ix_discord_tickets_ticket_number", "discord_tickets", ["ticket_number"])
    op.create_index("ix_discord_tickets_ticket_code", "discord_tickets", ["ticket_code"])
    op.create_index("ix_discord_tickets_type_key", "discord_tickets", ["type_key"])
    op.create_index("ix_discord_tickets_channel_id", "discord_tickets", ["channel_id"])
    op.create_index("ix_discord_tickets_creator_id", "discord_tickets", ["creator_id"])
    op.create_index("ix_discord_tickets_claimed_by_id", "discord_tickets", ["claimed_by_id"])
    op.create_index("ix_discord_tickets_priority", "discord_tickets", ["priority"])
    op.create_index("ix_discord_tickets_status", "discord_tickets", ["status"])
    op.create_index("ix_discord_tickets_close_at", "discord_tickets", ["close_at"])
    op.create_index("ix_discord_tickets_closed_at", "discord_tickets", ["closed_at"])
    op.create_index("ix_discord_tickets_transcript_saved", "discord_tickets", ["transcript_saved"])
    op.create_index("ix_discord_tickets_created_at", "discord_tickets", ["created_at"])


def downgrade():
    op.drop_table("discord_tickets")

"""Event log: start/join/lock/leave/end lines of live in-game events"""
from alembic import op
import sqlalchemy as sa

revision = "0024_event_log"
down_revision = "0023_payout_tax_share"
branch_labels = None
depends_on = None

def upgrade():
    # 0001 builds fresh installs from the current metadata, so the table may already exist.
    if "event_log" in sa.inspect(op.get_bind()).get_table_names(): return
    op.create_table("event_log",
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column("kind", sa.String(20), nullable=False),
        sa.Column("event_name", sa.String(100), nullable=True),
        sa.Column("player", sa.String(100), nullable=True),
        sa.Column("dedup_key", sa.String(200), nullable=False),
        sa.Column("at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("reporter_id", sa.BigInteger, nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False))
    op.create_index("ix_event_log_dedup_key", "event_log", ["dedup_key"])
    op.create_index("ix_event_log_at", "event_log", ["at"])

def downgrade():
    op.drop_table("event_log")

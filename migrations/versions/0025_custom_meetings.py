"""Custom (one-off) meetings"""
from alembic import op
import sqlalchemy as sa

revision = "0025_custom_meetings"
down_revision = "0024_event_log"
branch_labels = None
depends_on = None

def upgrade():
    # 0001 builds fresh installs from the current metadata, so the table may already exist.
    if "custom_meetings" in sa.inspect(op.get_bind()).get_table_names(): return
    op.create_table("custom_meetings",
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column("title", sa.String(200), nullable=False),
        sa.Column("scheduled_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("audience", sa.String(10), nullable=False),
        sa.Column("created_by", sa.BigInteger, nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("reminder_sent", sa.Boolean, server_default="false", nullable=False))
    op.create_index("ix_custom_meetings_scheduled_at", "custom_meetings", ["scheduled_at"])

def downgrade():
    op.drop_table("custom_meetings")

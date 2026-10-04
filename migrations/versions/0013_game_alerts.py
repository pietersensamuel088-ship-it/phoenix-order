"""game alerts reported from members' console logs"""
from alembic import op
import sqlalchemy as sa

revision = "0013_game_alerts"
down_revision = "0011_wheel_prize"
branch_labels = None
depends_on = None

def upgrade():
    # 0001 builds fresh installs from the current metadata, so the table may already exist.
    if sa.inspect(op.get_bind()).has_table("game_alerts"):
        return
    op.create_table(
        "game_alerts",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("kind", sa.String(16), nullable=False),
        sa.Column("dedup_key", sa.String(250), nullable=False),
        sa.Column("details", sa.JSON(), nullable=False),
        sa.Column("reporter_id", sa.BigInteger(), nullable=False),
        sa.Column("reporters", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("attempts", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("posted_at", sa.DateTime(timezone=True)),
        sa.Column("channel_id", sa.BigInteger()),
        sa.Column("message_id", sa.BigInteger()),
        sa.Column("error", sa.Text()),
    )
    op.create_index("ix_game_alerts_kind", "game_alerts", ["kind"])
    op.create_index("ix_game_alerts_dedup_key", "game_alerts", ["dedup_key"])
    op.create_index("ix_game_alerts_created_at", "game_alerts", ["created_at"])

def downgrade():
    op.drop_table("game_alerts")

"""add saved giveaway wheels"""
from alembic import op
import sqlalchemy as sa

revision = "0004_wheels"
down_revision = "0003_action_logging"
branch_labels = None
depends_on = None

def upgrade():
    # 0001 builds fresh installs from the current metadata, so the table may already exist.
    if "wheels" in sa.inspect(op.get_bind()).get_table_names():
        return
    op.create_table(
        "wheels",
        sa.Column("id", sa.String(16), primary_key=True),
        sa.Column("title", sa.String(200), nullable=False),
        sa.Column("names", sa.JSON(), nullable=False),
        sa.Column("source", sa.String(32), nullable=False),
        sa.Column("created_by", sa.BigInteger(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_wheels_created_at", "wheels", ["created_at"])

def downgrade():
    op.drop_index("ix_wheels_created_at", table_name="wheels")
    op.drop_table("wheels")

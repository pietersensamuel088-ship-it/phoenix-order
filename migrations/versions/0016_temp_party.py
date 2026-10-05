"""temporary party member grants"""
from alembic import op
import sqlalchemy as sa

revision = "0016_temp_party"
down_revision = "0015_announcement_mentions"
branch_labels = None
depends_on = None

def upgrade():
    # 0001 builds fresh installs from the current metadata, so the table may already exist.
    if sa.inspect(op.get_bind()).has_table("temp_party_grants"):
        return
    op.create_table(
        "temp_party_grants",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("member_id", sa.BigInteger(), sa.ForeignKey("members.discord_id"), nullable=False),
        sa.Column("reason", sa.Text(), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("granted_by", sa.BigInteger(), nullable=False),
        sa.Column("active", sa.Boolean(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("ended_at", sa.DateTime(timezone=True)),
        sa.Column("ended_by", sa.BigInteger()),
    )
    op.create_index("ix_temp_party_grants_member_id", "temp_party_grants", ["member_id"])
    op.create_index("ix_temp_party_grants_expires_at", "temp_party_grants", ["expires_at"])

def downgrade():
    op.drop_table("temp_party_grants")

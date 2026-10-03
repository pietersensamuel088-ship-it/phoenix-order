"""store synced Discord roles"""
from alembic import op
import sqlalchemy as sa
revision = "0002_discord_roles"
down_revision = "0001_initial"
branch_labels = None
depends_on = None
def upgrade():
    op.create_table("discord_roles",
        sa.Column("discord_role_id", sa.BigInteger(), primary_key=True),
        sa.Column("name", sa.String(100), nullable=False),
        sa.Column("position", sa.Integer(), nullable=False),
        sa.Column("color", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("managed", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
def downgrade(): op.drop_table("discord_roles")

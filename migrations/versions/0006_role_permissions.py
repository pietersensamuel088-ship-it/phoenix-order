"""store Discord role permissions and mark auto-synced ranks"""
from alembic import op
import sqlalchemy as sa

revision = "0006_role_permissions"
down_revision = "0005_member_status"
branch_labels = None
depends_on = None

def upgrade():
    # 0001 builds fresh installs from the current metadata, so the columns may already exist.
    inspector = sa.inspect(op.get_bind())
    if "permissions" not in {c["name"] for c in inspector.get_columns("discord_roles")}:
        op.add_column("discord_roles", sa.Column("permissions", sa.BigInteger(), nullable=False, server_default="0"))
    if "auto" not in {c["name"] for c in inspector.get_columns("ranks")}:
        op.add_column("ranks", sa.Column("auto", sa.Boolean(), nullable=False, server_default="false"))

def downgrade():
    op.drop_column("ranks", "auto")
    op.drop_column("discord_roles", "permissions")

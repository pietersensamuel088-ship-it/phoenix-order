"""tray app pairing token (sha256 hash) per member"""
from alembic import op
import sqlalchemy as sa

revision = "0017_console_token"
down_revision = "0016_temp_party"
branch_labels = None
depends_on = None

def upgrade():
    # 0001 builds fresh installs from the current metadata, so the columns may already exist.
    if "console_token_hash" in {c["name"] for c in sa.inspect(op.get_bind()).get_columns("members")}:
        return
    op.add_column("members", sa.Column("console_token_hash", sa.String(64)))
    op.add_column("members", sa.Column("console_token_created_at", sa.DateTime(timezone=True)))
    op.create_index("ix_members_console_token_hash", "members", ["console_token_hash"], unique=True)

def downgrade():
    op.drop_index("ix_members_console_token_hash", table_name="members")
    op.drop_column("members", "console_token_created_at")
    op.drop_column("members", "console_token_hash")

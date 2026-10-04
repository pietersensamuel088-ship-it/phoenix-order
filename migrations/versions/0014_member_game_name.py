"""members' in-game names, used to tell which raid kills involve the gang"""
from alembic import op
import sqlalchemy as sa

revision = "0014_member_game_name"
down_revision = "0013_game_alerts"
branch_labels = None
depends_on = None

def upgrade():
    # 0001 builds fresh installs from the current metadata, so the column may already exist.
    if "game_name" not in {c["name"] for c in sa.inspect(op.get_bind()).get_columns("members")}:
        op.add_column("members", sa.Column("game_name", sa.String(100)))

def downgrade():
    op.drop_column("members", "game_name")

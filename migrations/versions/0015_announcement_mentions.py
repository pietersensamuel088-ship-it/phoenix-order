"""who an announcement pings when posted to Discord"""
from alembic import op
import sqlalchemy as sa

revision = "0015_announcement_mentions"
down_revision = "0014_member_game_name"
branch_labels = None
depends_on = None

def upgrade():
    # 0001 builds fresh installs from the current metadata, so the column may already exist.
    if "mentions" not in {c["name"] for c in sa.inspect(op.get_bind()).get_columns("announcements")}:
        op.add_column("announcements", sa.Column("mentions", sa.JSON()))

def downgrade():
    op.drop_column("announcements", "mentions")

"""remember which Discord messages hold each announcement"""
from alembic import op
import sqlalchemy as sa

revision = "0009_announcement_discord_posts"
down_revision = "0008_tickets"
branch_labels = None
depends_on = None

def upgrade():
    # 0001 builds fresh installs from the current metadata, so the column may already exist.
    if "discord_posts" not in {c["name"] for c in sa.inspect(op.get_bind()).get_columns("announcements")}:
        op.add_column("announcements", sa.Column("discord_posts", sa.JSON(), nullable=True))

def downgrade():
    op.drop_column("announcements", "discord_posts")

"""meeting note announcements and wheel winners"""
from alembic import op
import sqlalchemy as sa

revision = "0007_meeting_notes"
down_revision = "0006_role_permissions"
branch_labels = None
depends_on = None

def upgrade():
    # 0001 builds fresh installs from the current metadata, so the columns may already exist.
    inspector = sa.inspect(op.get_bind())
    announcements = {c["name"] for c in inspector.get_columns("announcements")}
    if "kind" not in announcements:
        op.add_column("announcements", sa.Column("kind", sa.String(20), nullable=False, server_default="general"))
    if "details" not in announcements:
        op.add_column("announcements", sa.Column("details", sa.JSON(), nullable=True))
    if "winners" not in {c["name"] for c in inspector.get_columns("wheels")}:
        op.add_column("wheels", sa.Column("winners", sa.JSON(), nullable=False, server_default="[]"))

def downgrade():
    op.drop_column("wheels", "winners")
    op.drop_column("announcements", "details")
    op.drop_column("announcements", "kind")

"""Add re_read_requested_at flag to payout_rounds"""
from alembic import op
import sqlalchemy as sa

revision = "0021_add_re_read_flag"
down_revision = "0020_last_ingest_at"
branch_labels = None
depends_on = None

def upgrade():
    # 0001 builds fresh installs from the current metadata, so the column may already exist.
    if "re_read_requested_at" in {c["name"] for c in sa.inspect(op.get_bind()).get_columns("payout_rounds")}:
        return
    op.add_column("payout_rounds", sa.Column("re_read_requested_at", sa.DateTime(timezone=True), nullable=True))

def downgrade():
    op.drop_column("payout_rounds", "re_read_requested_at")

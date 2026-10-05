"""Track when tray last sent console lines for dual-mode payout logic"""
from alembic import op
import sqlalchemy as sa

revision = "0020_last_ingest_at"
down_revision = "0019_payout_rounds"
branch_labels = None
depends_on = None

def upgrade():
    op.add_column("members", sa.Column("last_ingest_at", sa.DateTime(timezone=True), nullable=True))

def downgrade():
    op.drop_column("members", "last_ingest_at")

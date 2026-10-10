"""payout_payments.kind: paid | partial | iou"""
from alembic import op
import sqlalchemy as sa

revision = "0026_payout_payment_kind"
down_revision = "0025_custom_meetings"
branch_labels = None
depends_on = None

def upgrade():
    # 0001 builds fresh installs from the current metadata, so the column may already exist.
    if "kind" not in {c["name"] for c in sa.inspect(op.get_bind()).get_columns("payout_payments")}:
        op.add_column("payout_payments", sa.Column("kind", sa.String(8), nullable=False, server_default="paid"))

def downgrade():
    op.drop_column("payout_payments", "kind")

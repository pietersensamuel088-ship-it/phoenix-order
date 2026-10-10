"""payout_rounds.report_message_id / report_dirty: one edited Discord report per round"""
from alembic import op
import sqlalchemy as sa

revision = "0027_payout_report_message"
down_revision = "0026_payout_payment_kind"
branch_labels = None
depends_on = None

def upgrade():
    # 0001 builds fresh installs from the current metadata, so the columns may already exist.
    have = {c["name"] for c in sa.inspect(op.get_bind()).get_columns("payout_rounds")}
    if "report_message_id" not in have:
        op.add_column("payout_rounds", sa.Column("report_message_id", sa.BigInteger))
    if "report_dirty" not in have:
        op.add_column("payout_rounds", sa.Column("report_dirty", sa.Boolean, nullable=False, server_default=sa.false()))

def downgrade():
    op.drop_column("payout_rounds", "report_dirty")
    op.drop_column("payout_rounds", "report_message_id")

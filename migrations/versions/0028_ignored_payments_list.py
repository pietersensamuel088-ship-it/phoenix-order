"""payout_rounds.last_ignored_payment: String(400) -> Text, now holds a JSON list of unmatched payments"""
from alembic import op
import sqlalchemy as sa

revision = "0028_ignored_payments_list"
down_revision = "0027_payout_report_message"
branch_labels = None
depends_on = None

def upgrade():
    op.alter_column("payout_rounds", "last_ignored_payment", type_=sa.Text, existing_nullable=True)

def downgrade():
    op.execute("UPDATE payout_rounds SET last_ignored_payment = NULL WHERE last_ignored_payment IS NOT NULL AND length(last_ignored_payment) > 400")  # a longer list cannot be cut mid-JSON
    op.alter_column("payout_rounds", "last_ignored_payment", type_=sa.String(400), existing_nullable=True)

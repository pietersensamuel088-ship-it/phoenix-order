"""Payout rounds: settle withdrawals when a payment is recorded, remember the last ignored payment"""
from alembic import op
import sqlalchemy as sa

revision = "0022_payout_settled"
down_revision = "0021_add_re_read_flag"
branch_labels = None
depends_on = None

def _cols(table):
    return {c["name"] for c in sa.inspect(op.get_bind()).get_columns(table)}

def upgrade():
    # 0001 builds fresh installs from the current metadata, so the columns may already exist.
    if "settled_at" not in _cols("payout_withdrawals"):
        op.add_column("payout_withdrawals", sa.Column("settled_at", sa.DateTime(timezone=True), nullable=True))
    if "last_ignored_payment" not in _cols("payout_rounds"):
        op.add_column("payout_rounds", sa.Column("last_ignored_payment", sa.String(400), nullable=True))

def downgrade():
    op.drop_column("payout_rounds", "last_ignored_payment")
    op.drop_column("payout_withdrawals", "settled_at")

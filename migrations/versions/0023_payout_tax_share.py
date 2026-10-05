"""payout_payments.tax and payout_rounds.share"""
from alembic import op
import sqlalchemy as sa

revision = "0023_payout_tax_share"
down_revision = "0021_add_re_read_flag"
branch_labels = None
depends_on = None

def _cols(t): return {c["name"] for c in sa.inspect(op.get_bind()).get_columns(t)}

def upgrade():
    # 0001 builds fresh installs from the current metadata, so the columns may already exist.
    if "tax" not in _cols("payout_payments"):
        op.add_column("payout_payments", sa.Column("tax", sa.Integer(), nullable=False, server_default="0"))
    if "share" not in _cols("payout_rounds"):
        op.add_column("payout_rounds", sa.Column("share", sa.Boolean(), nullable=False, server_default=sa.true()))

def downgrade():
    op.drop_column("payout_rounds", "share")
    op.drop_column("payout_payments", "tax")

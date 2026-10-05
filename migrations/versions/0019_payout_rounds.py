"""payout rounds: withdrawals and payments tracking"""
from alembic import op
import sqlalchemy as sa

revision = "0019_payout_rounds"
down_revision = "0018_tray_heartbeat"
branch_labels = None
depends_on = None

def upgrade():
    # 0001 builds fresh installs from the current metadata, so tables may already exist.
    if not sa.inspect(op.get_bind()).has_table("payout_rounds"):
        op.create_table(
            "payout_rounds",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("member_id", sa.BigInteger(), sa.ForeignKey("members.discord_id"), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
            sa.Column("closed_at", sa.DateTime(timezone=True)),
            sa.Column("tax_rate", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("copied_amount", sa.Integer()),
        )
        op.create_index("ix_payout_rounds_member_id", "payout_rounds", ["member_id"])

    if not sa.inspect(op.get_bind()).has_table("payout_withdrawals"):
        op.create_table(
            "payout_withdrawals",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("round_id", sa.Integer(), sa.ForeignKey("payout_rounds.id"), nullable=False),
            sa.Column("source", sa.String(16), nullable=False),
            sa.Column("amount", sa.Integer(), nullable=False),
            sa.Column("withdrawn_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        )
        op.create_index("ix_payout_withdrawals_round_id", "payout_withdrawals", ["round_id"])

    if not sa.inspect(op.get_bind()).has_table("payout_payments"):
        op.create_table(
            "payout_payments",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("round_id", sa.Integer(), sa.ForeignKey("payout_rounds.id"), nullable=False),
            sa.Column("payer_name", sa.String(100), nullable=False),
            sa.Column("amount", sa.Integer(), nullable=False),
            sa.Column("matched_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        )
        op.create_index("ix_payout_payments_round_id", "payout_payments", ["round_id"])

def downgrade():
    op.drop_table("payout_payments")
    op.drop_table("payout_withdrawals")
    op.drop_table("payout_rounds")

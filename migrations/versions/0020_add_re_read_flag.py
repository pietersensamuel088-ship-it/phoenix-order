"""Add re_read_requested_at flag to payout_rounds"""
from alembic import op
import sqlalchemy as sa

revision = "0020_add_re_read_flag"
down_revision = "0019_payout_rounds"
branch_labels = None
depends_on = None

def upgrade():
    if sa.inspect(op.get_bind()).has_table("payout_rounds"):
        # Check if column already exists
        columns = [col.name for col in sa.inspect(op.get_bind()).get_columns("payout_rounds")]
        if "re_read_requested_at" not in columns:
            op.add_column("payout_rounds", sa.Column("re_read_requested_at", sa.DateTime(timezone=True), nullable=True))

def downgrade():
    if sa.inspect(op.get_bind()).has_table("payout_rounds"):
        op.drop_column("payout_rounds", "re_read_requested_at")

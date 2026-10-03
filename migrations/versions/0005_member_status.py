"""store the member's Discord presence status"""
from alembic import op
import sqlalchemy as sa

revision = "0005_member_status"
down_revision = "0004_wheels"
branch_labels = None
depends_on = None

def upgrade():
    # 0001 builds fresh installs from the current metadata, so the column may already exist.
    columns = {column["name"] for column in sa.inspect(op.get_bind()).get_columns("members")}
    if "status" not in columns:
        op.add_column("members", sa.Column("status", sa.String(16), nullable=True))

def downgrade():
    op.drop_column("members", "status")

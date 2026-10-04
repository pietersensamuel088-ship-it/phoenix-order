"""giveaway prize and screenshot on wheels"""
from alembic import op
import sqlalchemy as sa

revision = "0011_wheel_prize"
down_revision = "0010_meeting_forms"
branch_labels = None
depends_on = None

COLUMNS = [
    sa.Column("prize", sa.String(200)),
    sa.Column("image", sa.LargeBinary()),
    sa.Column("image_type", sa.String(32)),
    sa.Column("image_version", sa.String(16)),
]

def upgrade():
    # 0001 builds fresh installs from the current metadata, so the columns may already exist.
    existing = {c["name"] for c in sa.inspect(op.get_bind()).get_columns("wheels")}
    for column in COLUMNS:
        if column.name not in existing:
            op.add_column("wheels", column)

def downgrade():
    for column in reversed(COLUMNS):
        op.drop_column("wheels", column.name)

"""tray heartbeat/status columns per member"""
from alembic import op
import sqlalchemy as sa

revision = "0018_tray_heartbeat"
down_revision = "0017_console_token"
branch_labels = None
depends_on = None

COLS = [("last_seen_at", sa.DateTime(timezone=True)), ("last_state", sa.String(20)), ("gmod_running", sa.Boolean()),
        ("app_version", sa.String(50)), ("last_test_at", sa.DateTime(timezone=True))]

def upgrade():
    # 0001 builds fresh installs from the current metadata, so the columns may already exist.
    have = {c["name"] for c in sa.inspect(op.get_bind()).get_columns("members")}
    for name, typ in COLS:
        if name not in have: op.add_column("members", sa.Column(name, typ))

def downgrade():
    for name, _ in reversed(COLS): op.drop_column("members", name)

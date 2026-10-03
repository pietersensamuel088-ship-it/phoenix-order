"""add editable Discord record references and audit delivery queue"""
from alembic import op
import sqlalchemy as sa

revision = "0003_action_logging"
down_revision = "0002_discord_roles"
branch_labels = None
depends_on = None

def upgrade():
    # 0001 creates its tables from the current SQLAlchemy metadata for fresh
    # installs, so make this migration safe for both new and existing databases.
    inspector = sa.inspect(op.get_bind())
    columns = {table: {column["name"] for column in inspector.get_columns(table)} for table in ("blacklists", "loas", "audit_logs")}

    def add_if_missing(table, column):
        if column.name not in columns[table]:
            op.add_column(table, column)

    add_if_missing("blacklists", sa.Column("channel_id", sa.BigInteger(), nullable=True))
    add_if_missing("blacklists", sa.Column("message_id", sa.BigInteger(), nullable=True))
    add_if_missing("loas", sa.Column("channel_id", sa.BigInteger(), nullable=True))
    add_if_missing("loas", sa.Column("message_id", sa.BigInteger(), nullable=True))
    add_if_missing("audit_logs", sa.Column("discord_status", sa.String(20), nullable=False, server_default="pending"))
    add_if_missing("audit_logs", sa.Column("discord_attempts", sa.Integer(), nullable=False, server_default="0"))
    add_if_missing("audit_logs", sa.Column("discord_error", sa.Text(), nullable=True))
    add_if_missing("audit_logs", sa.Column("discord_message_id", sa.BigInteger(), nullable=True))
    op.execute("UPDATE audit_logs SET discord_status = 'sent'")
    indexes = {index["name"] for index in inspector.get_indexes("audit_logs")}
    if "ix_audit_logs_discord_status" not in indexes:
        op.create_index("ix_audit_logs_discord_status", "audit_logs", ["discord_status"])

def downgrade():
    op.drop_index("ix_audit_logs_discord_status", table_name="audit_logs")
    op.drop_column("audit_logs", "discord_message_id")
    op.drop_column("audit_logs", "discord_error")
    op.drop_column("audit_logs", "discord_attempts")
    op.drop_column("audit_logs", "discord_status")
    op.drop_column("loas", "message_id")
    op.drop_column("loas", "channel_id")
    op.drop_column("blacklists", "message_id")
    op.drop_column("blacklists", "channel_id")

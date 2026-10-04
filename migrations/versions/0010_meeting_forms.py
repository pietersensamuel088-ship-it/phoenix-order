"""weekly meeting forms"""
from alembic import op
import sqlalchemy as sa

revision = "0010_meeting_forms"
down_revision = "0009_announcement_discord_posts"
branch_labels = None
depends_on = None

def upgrade():
    # 0001 builds fresh installs from the current metadata, so the table may already exist.
    if "meeting_forms" in sa.inspect(op.get_bind()).get_table_names():
        return
    op.create_table(
        "meeting_forms",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("meeting_date", sa.Date(), nullable=False),
        sa.Column("member_id", sa.BigInteger(), nullable=False),
        sa.Column("attendance", sa.String(10), nullable=False),
        sa.Column("absence_reason", sa.Text()),
        sa.Column("topics", sa.Text()),
        sa.Column("suggestions", sa.Text()),
        sa.Column("concerns", sa.Text()),
        sa.Column("shoutouts", sa.Text()),
        sa.Column("status", sa.String(10), nullable=False, server_default="pending"),
        sa.Column("staff_note", sa.Text()),
        sa.Column("reviewed_by", sa.BigInteger()),
        sa.Column("reviewed_at", sa.DateTime(timezone=True)),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("meeting_date", "member_id", name="uq_meeting_form_member"),
    )
    op.create_index("ix_meeting_forms_meeting_date", "meeting_forms", ["meeting_date"])
    op.create_index("ix_meeting_forms_member_id", "meeting_forms", ["member_id"])
    op.create_index("ix_meeting_forms_status", "meeting_forms", ["status"])

def downgrade():
    op.drop_table("meeting_forms")

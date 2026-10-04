"""support tickets and member forms"""
from alembic import op
import sqlalchemy as sa

revision = "0008_tickets"
down_revision = "0007_meeting_notes"
branch_labels = None
depends_on = None

def upgrade():
    inspector = sa.inspect(op.get_bind())
    if "tickets" not in inspector.get_table_names():
        op.create_table(
            "tickets",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("category", sa.String(50), nullable=False, index=True),
            sa.Column("title", sa.String(200), nullable=False),
            sa.Column("description", sa.Text(), nullable=False),
            sa.Column("target_name", sa.String(100), nullable=True),
            sa.Column("target_id", sa.String(50), nullable=True),
            sa.Column("is_anonymous", sa.Boolean(), nullable=False, default=False, server_default=sa.text("false")),
            sa.Column("author_id", sa.BigInteger(), nullable=False, index=True),
            sa.Column("status", sa.String(20), nullable=False, default="open", server_default="open", index=True),
            sa.Column("staff_notes", sa.Text(), nullable=True),
            sa.Column("messages", sa.JSON(), nullable=False, server_default="[]"),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), index=True),
            sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=True),
        )

def downgrade():
    op.drop_table("tickets")

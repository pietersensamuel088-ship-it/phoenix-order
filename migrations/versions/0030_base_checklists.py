"""Base Checklists system: base_checks and base_check_images tables"""
from alembic import op
import sqlalchemy as sa

revision = "0030_base_checklists"
down_revision = "0029_discord_tickets"
branch_labels = None
depends_on = None


def upgrade():
    inspector = sa.inspect(op.get_bind())
    existing_tables = inspector.get_table_names()

    if "base_checks" not in existing_tables:
        op.create_table(
            "base_checks",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("base_type", sa.String(20), nullable=False),
            sa.Column("owner_name", sa.String(120), nullable=True),
            sa.Column("steam_id64", sa.String(17), nullable=True),
            sa.Column("reset_period", sa.String(50), nullable=True),
            sa.Column("status", sa.String(20), nullable=False, server_default="in_progress"),
            sa.Column("notes", sa.Text(), nullable=True),
            sa.Column("items", sa.JSON(), nullable=False, server_default="[]"),
            sa.Column("recheck_history", sa.JSON(), nullable=False, server_default="[]"),
            sa.Column("created_by_id", sa.BigInteger(), nullable=False),
            sa.Column("created_by_name", sa.String(120), nullable=False),
            sa.Column("last_checked_by_id", sa.BigInteger(), nullable=True),
            sa.Column("last_checked_by_name", sa.String(120), nullable=True),
            sa.Column("last_checked_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        )
        op.create_index("ix_base_checks_base_type", "base_checks", ["base_type"])
        op.create_index("ix_base_checks_steam_id64", "base_checks", ["steam_id64"])
        op.create_index("ix_base_checks_reset_period", "base_checks", ["reset_period"])
        op.create_index("ix_base_checks_status", "base_checks", ["status"])
        op.create_index("ix_base_checks_created_by_id", "base_checks", ["created_by_id"])
        op.create_index("ix_base_checks_created_at", "base_checks", ["created_at"])

    if "base_check_images" not in existing_tables:
        op.create_table(
            "base_check_images",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("check_id", sa.Integer(), sa.ForeignKey("base_checks.id", ondelete="CASCADE"), nullable=False),
            sa.Column("filename", sa.String(255), nullable=False),
            sa.Column("image", sa.LargeBinary(), nullable=False),
            sa.Column("image_type", sa.String(32), nullable=False),
            sa.Column("byte_size", sa.Integer(), nullable=False),
            sa.Column("created_by_id", sa.BigInteger(), nullable=False),
            sa.Column("created_by_name", sa.String(120), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        )
        op.create_index("ix_base_check_images_check_id", "base_check_images", ["check_id"])
        op.create_index("ix_base_check_images_created_at", "base_check_images", ["created_at"])


def downgrade():
    op.drop_table("base_check_images")
    op.drop_table("base_checks")

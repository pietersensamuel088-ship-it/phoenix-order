"""Gang Megabase Templates and Image Presets

Revision ID: 0032_gang_megabase_templates
Revises: 0031_player_database
Create Date: 2026-10-17 16:55:00
"""
from alembic import op
import sqlalchemy as sa

revision = "0032_gang_megabase_templates"
down_revision = "0031_player_database"
branch_labels = None
depends_on = None


def upgrade():
    inspector = sa.inspect(op.get_bind())
    existing_tables = inspector.get_table_names()

    # 1. gang_templates
    if "gang_templates" not in existing_tables:
        op.create_table(
            "gang_templates",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("name", sa.String(120), nullable=False),
            sa.Column("tag", sa.String(60), nullable=True),
            sa.Column("description", sa.Text(), nullable=True),
            sa.Column("default_location", sa.String(120), nullable=True),
            sa.Column("color", sa.String(30), nullable=False, server_default="ember"),
            sa.Column("created_by_id", sa.BigInteger(), nullable=False),
            sa.Column("created_by_name", sa.String(120), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        )
        op.create_index("ix_gang_templates_name", "gang_templates", ["name"])
        op.create_index("ix_gang_templates_tag", "gang_templates", ["tag"])
        op.create_index("ix_gang_templates_created_by_id", "gang_templates", ["created_by_id"])
        op.create_index("ix_gang_templates_created_at", "gang_templates", ["created_at"])

    # 2. gang_megabases
    if "gang_megabases" not in existing_tables:
        op.create_table(
            "gang_megabases",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("template_id", sa.Integer(), sa.ForeignKey("gang_templates.id", ondelete="CASCADE"), nullable=False),
            sa.Column("title", sa.String(120), nullable=False),
            sa.Column("location", sa.String(120), nullable=True),
            sa.Column("builder_name", sa.String(120), nullable=True),
            sa.Column("builder_steam_id", sa.String(17), nullable=True),
            sa.Column("notes", sa.Text(), nullable=True),
            sa.Column("tags", sa.JSON(), nullable=False, server_default="[]"),
            sa.Column("created_by_id", sa.BigInteger(), nullable=False),
            sa.Column("created_by_name", sa.String(120), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        )
        op.create_index("ix_gang_megabases_template_id", "gang_megabases", ["template_id"])
        op.create_index("ix_gang_megabases_builder_steam_id", "gang_megabases", ["builder_steam_id"])
        op.create_index("ix_gang_megabases_created_by_id", "gang_megabases", ["created_by_id"])
        op.create_index("ix_gang_megabases_created_at", "gang_megabases", ["created_at"])

    # 3. gang_megabase_images
    if "gang_megabase_images" not in existing_tables:
        op.create_table(
            "gang_megabase_images",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("megabase_id", sa.Integer(), sa.ForeignKey("gang_megabases.id", ondelete="CASCADE"), nullable=False),
            sa.Column("filename", sa.String(255), nullable=False),
            sa.Column("caption", sa.String(200), nullable=True),
            sa.Column("order_index", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("image", sa.LargeBinary(), nullable=False),
            sa.Column("image_type", sa.String(32), nullable=False),
            sa.Column("byte_size", sa.Integer(), nullable=False),
            sa.Column("created_by_id", sa.BigInteger(), nullable=False),
            sa.Column("created_by_name", sa.String(120), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        )
        op.create_index("ix_gang_megabase_images_megabase_id", "gang_megabase_images", ["megabase_id"])
        op.create_index("ix_gang_megabase_images_created_at", "gang_megabase_images", ["created_at"])


def downgrade():
    op.drop_table("gang_megabase_images")
    op.drop_table("gang_megabases")
    op.drop_table("gang_templates")

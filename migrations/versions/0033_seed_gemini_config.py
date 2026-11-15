"""Seed Gemini API key and model config in settings

Revision ID: 0033_seed_gemini_config
Revises: 0032_gang_megabase_templates
Create Date: 2026-11-15 16:05:00
"""
from alembic import op
import sqlalchemy as sa
import json

revision = "0033_seed_gemini_config"
down_revision = "0032_gang_megabase_templates"
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing_tables = inspector.get_table_names()

    if "settings" in existing_tables:
        # Check if gemini_config exists
        res = bind.execute(sa.text("SELECT value FROM settings WHERE key = 'gemini_config'")).fetchone()
        default_config = {
            "api_key": "AQ.Ab8RN6JVOByUZu9J25zODVDH8hYi_-RHzRlWcvxpYziByr-8Qw",
            "model": "gemini-flash-lite-latest",
        }
        if not res:
            bind.execute(
                sa.text("INSERT INTO settings (key, value) VALUES ('gemini_config', :val)"),
                {"val": json.dumps(default_config)},
            )
        else:
            val = res[0]
            if isinstance(val, str):
                try:
                    val = json.loads(val)
                except Exception:
                    val = {}
            if not isinstance(val, dict):
                val = {}
            if not val.get("api_key"):
                val["api_key"] = default_config["api_key"]
                val["model"] = default_config["model"]
                bind.execute(
                    sa.text("UPDATE settings SET value = :val WHERE key = 'gemini_config'"),
                    {"val": json.dumps(val)},
                )


def downgrade():
    pass

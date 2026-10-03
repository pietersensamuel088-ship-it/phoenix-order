"""initial Phoenix Order schema"""
from alembic import op
from backend.app.models import Base
revision="0001_initial"; down_revision=None; branch_labels=None; depends_on=None
def upgrade():
    # Keep this historical migration stable: Discord roles are introduced by 0002.
    Base.metadata.create_all(op.get_bind(), tables=[t for t in Base.metadata.sorted_tables if t.name != "discord_roles"])
def downgrade(): Base.metadata.drop_all(op.get_bind())

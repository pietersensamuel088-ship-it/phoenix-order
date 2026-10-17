from alembic import context
from backend.app.config import settings
from backend.app.models import Base

config = context.config

db_url = settings().database_url
if db_url.startswith("postgresql+asyncpg://"):
    sync_url = db_url.replace("postgresql+asyncpg://", "postgresql+psycopg://", 1)
elif db_url.startswith("postgresql://"):
    sync_url = db_url.replace("postgresql://", "postgresql+psycopg://", 1)
elif "+asyncpg" in db_url:
    sync_url = db_url.replace("+asyncpg", "")
elif "+aiosqlite" in db_url:
    sync_url = db_url.replace("+aiosqlite", "")
else:
    sync_url = db_url

config.set_main_option("sqlalchemy.url", sync_url)
target_metadata = Base.metadata


def run_migrations_offline():
    context.configure(url=config.get_main_option("sqlalchemy.url"), target_metadata=target_metadata, literal_binds=True)
    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online():
    from sqlalchemy import create_engine

    connectable = create_engine(config.get_main_option("sqlalchemy.url"))
    with connectable.connect() as connection:
        context.configure(connection=connection, target_metadata=target_metadata)
        with context.begin_transaction():
            context.run_migrations()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()

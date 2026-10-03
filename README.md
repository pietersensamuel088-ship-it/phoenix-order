# Phoenix Order management platform

Phoenix Order is a Discord-authoritative management system for guild `1516016433773936750`. It keeps the existing `discord.py` bot intact while adding a FastAPI API, React/Vite site, PostgreSQL history, Discord OAuth2 staff access, and Docker deployment.

## What was preserved

`bot.py` remains the bot entry point and retains `/base`, `/updatebase`, `/postloa`, `/looksteam`, `/blacklist`, persistent LOA buttons and expiry, welcome embeds, Steam profile enrichment, and all existing JSON state files. The original JSON files are deliberately not removed; PostgreSQL receives all new activity. The bot now also syncs members on startup/join/update/leave and processes website requests securely.

## Architecture

Discord is authoritative for member identity, membership, avatars and roles. The bot mirrors those into `members` using Discord ID as the primary key. PostgreSQL holds ranks, LOA and blacklist records, actions, announcements and immutable audit history. The API never has the bot token. A staff request is authorized against OAuth roles and configured rank permissions, written to `managed_actions`, then revalidated against the live Discord role hierarchy by the bot before any role is changed.

## First deployment

1. Copy `.env.example` to `.env`; retain your existing bot values and add the OAuth, database and session values. Generate `SESSION_SECRET` with a long random value. Set `COOKIE_SECURE=true` when served through HTTPS.
2. In Discord Developer Portal, enable **Server Members Intent**, create an OAuth2 redirect matching `DISCORD_REDIRECT_URI`, and add scopes `identify` and `guilds.members.read`. The bot needs Manage Roles, Send Messages, Embed Links, Read Message History, and its role must be above every managed rank.
3. Start it: `docker compose up -d --build`. The API container runs `alembic upgrade head` before starting. Open `http://SERVER:8080`.
4. Bootstrap ranks from Discord with `/configurerank` (requires Manage Server): configure Leader, Council/High Command and Officer roles, set larger `position` for greater authority, enable `staff_access`, and grant only required permissions: `admin`, `members.read`, `members.rank`, `blacklist.manage`, `loa.read`, `audit.read`. Thereafter an `admin` can manage ranks through `PUT /api/ranks/{role_id}`. Each rank maps exactly one Discord role ID.

## Operations

API documentation is at `/api/docs` through the API service (or reverse proxy it). All staff endpoints require the signed HTTP-only OAuth session. The public roster is `/api/public/members`; private member profiles, ranks, audit logs, blacklists, LOA, announcements, dashboard and promotion/demotion endpoints are documented in OpenAPI.

Website role changes always require a reason and are queue-backed. The bot rejects self-changes, attempts at equal/higher ranks, invalid rank direction and Discord role hierarchy violations, then records the result and sends a log embed. Do not expose port 8000 publicly; expose only the web reverse proxy with TLS and set `FRONTEND_ORIGIN`, `PUBLIC_APP_URL`, `DISCORD_REDIRECT_URI`, and `COOKIE_SECURE` to production HTTPS URLs.

## Backups and restore

The `backups` service creates daily PostgreSQL custom-format dumps in the `postgres_backups` Docker volume and prunes after `BACKUP_RETENTION_DAYS` (14 by default). Copy dumps off the Proxmox host regularly:

```sh
docker compose exec backups ls -lah /backups
docker compose exec -T db pg_restore -U "$POSTGRES_USER" -d phoenix --clean --if-exists < phoenix-YYYYMMDDTHHMMSSZ.dump
```

Stop API and bot before restore, then restart them. Test restores on a separate database first.

## Proxmox

Run Docker Compose inside a supported Debian/Ubuntu VM, not an unprivileged LXC unless nesting and required kernel features are configured. Put Nginx/Caddy/Traefik in front of the `web` service for TLS, keep PostgreSQL on the internal Docker network, use a VM backup plus copied database dumps, and configure a DNS name before setting production OAuth URLs.

## Development and troubleshooting

Install both requirements files for a local Python environment. Run migrations with `alembic upgrade head`, API with `uvicorn backend.app.main:app --reload`, bot with `python bot.py`, and web with `cd web && npm install && npm run dev`. If OAuth rejects a user, check they are in the configured guild, their member sync completed, and their configured rank has `staff_access`. If actions fail, check the bot role position and the bot logs; failed queue entries retain the reason. Secrets must only exist in `.env`, never frontend files.

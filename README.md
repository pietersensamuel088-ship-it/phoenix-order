# Phoenix Order Management Platform

Phoenix Order connects the existing `discord.py` bot, a FastAPI API, PostgreSQL, Redis, and the React Command Center. Discord remains the authority for membership, roles, avatars, and online state. PostgreSQL stores organisational history, reasons, and audit records using Discord ID as the permanent member key.

## Existing bot functionality retained

`bot.py` remains the entry point. It preserves `/base`, `/updatebase`, `/postloa`, `/looksteam`, `/blacklist`, `/spin` (wheel-of-names links from a voice channel, role, or the whole server), welcome embeds, Steam enrichment, persistent LOA buttons and expiry, and the existing JSON state files. The website uses the same bot and Steam integration; it does not create a second bot.

## Deploy

1. Copy `.env.example` to `.env` and keep your existing Discord bot and Steam values.
2. Set `WEB_PORT` to an unused port, for example `8092`.
3. Set `AUDIT_LOG_CHANNEL_ID=1555890491973963907`.
4. Set `RATE_LIMIT_STORAGE_URI=redis://redis:6379/0`.
5. Set the dedicated action log channels:

```env
BLACKLIST_REMOVAL_LOG_CHANNEL_ID=1555974203449024582
LOA_ACTION_LOG_CHANNEL_ID=1555974271367389255
BASE_CHANGE_LOG_CHANNEL_ID=1555974339675947170
PURGE_LOG_CHANNEL_ID=1555974711446609990
```

6. Start or update the stack:

```sh
docker compose up -d --build
docker compose logs -f api bot
```

The API automatically runs `alembic upgrade head`. The site is then at `http://SERVER:WEB_PORT`.

## Discord OAuth and permissions

In the Discord Developer Portal, enable Server Members Intent. Create an OAuth redirect exactly matching `DISCORD_REDIRECT_URI`, with `identify` and `guilds.members.read` scopes. The bot needs View Channel, Send Messages, Embed Links, Read Message History, and Manage Roles. Its highest role must be above every rank and the LOA role it manages.

Use `/configurerank` to make existing Discord roles into Phoenix ranks. Higher `position` means higher authority. Give staff ranks `staff_access=true` and only the permissions they need:

- `admin`
- `members.read`
- `members.rank`
- `blacklist.manage`
- `loa.read`
- `loa.manage`
- `audit.read`

## Command Center operations

Staff can add, amend, and remove blacklist records; create, amend, and end LOAs; and update Base Information from the Command Center. The bot updates the original linked Discord embed whenever possible. Each action is stored with its old and new values and is sent to the audit channel with a generated reference such as `PO-AUD-000123`, the Discord actor name, and their Discord ID.

The Command Center refreshes live data every 15 seconds while visible, refreshes when the browser regains focus, and includes a manual Refresh control. Queue-backed actions also schedule a follow-up refresh after the bot has processed them. Blacklist public IDs are reserved in PostgreSQL, so rebuilding the bot container cannot reset or duplicate their counter.

Audit delivery is durable, batched, rate-limited, and retried up to five times. The audit channel must allow the bot to view it, send messages, and embed links.

Blacklist removals, LOA actions, Base changes, and channel purges are routed to their dedicated channel IDs. Other events continue to use `AUDIT_LOG_CHANNEL_ID`. `/purge` requires Discord Administrator, an explicit `confirm:true`, and has a per-admin cooldown. The bot needs Manage Messages and Read Message History in any channel it purges.

## Backups and restore

The `backups` service creates daily PostgreSQL custom-format dumps and retains them for `BACKUP_RETENTION_DAYS` (14 by default). Copy backups off the host regularly.

```sh
docker compose exec backups ls -lah /backups
docker compose stop api bot
docker compose exec -T db pg_restore -U "$POSTGRES_USER" -d phoenix --clean --if-exists < phoenix-YYYYMMDDTHHMMSSZ.dump
docker compose start api bot
```

Test restores against a separate database first.

## Proxmox notes

Run Docker Compose inside a Debian or Ubuntu VM. Keep PostgreSQL and Redis internal to Docker; expose only the web service. When adding a domain, set `FRONTEND_ORIGIN`, `PUBLIC_APP_URL`, `DISCORD_REDIRECT_URI`, and `COOKIE_SECURE=true`, then put Caddy, Nginx, or Traefik in front for HTTPS.

## Cloudflare Tunnel (`phoenix.sa1nt.xyz`)

The Compose stack includes a `cloudflared` connector. Create a remotely managed tunnel in Cloudflare under **Networking → Tunnels**, then create a Published application route with hostname `phoenix.sa1nt.xyz` and service URL `http://web:80`. Cloudflare automatically creates the tunnel DNS record for the published hostname.

Copy only the tunnel token (the long `eyJ...` value) into the server `.env`; never commit it:

```env
CLOUDFLARE_TUNNEL_TOKEN=replace-with-the-cloudflare-tunnel-token
FRONTEND_ORIGIN=https://phoenix.sa1nt.xyz
PUBLIC_APP_URL=https://phoenix.sa1nt.xyz
DISCORD_REDIRECT_URI=https://phoenix.sa1nt.xyz/api/auth/callback
COOKIE_SECURE=true
```

Add that exact HTTPS callback URL to the Discord application under **OAuth2 → Redirects**. Start the connector with `docker compose up -d cloudflared`, verify it with `docker compose logs --tail=100 cloudflared`, and then recreate `api` so it reads the production URLs. The tunnel makes an outbound connection, so port `8092` does not need to be forwarded through the router.

## Troubleshooting

- If OAuth rejects a user, confirm they are in the guild, member sync has completed, and their configured rank has staff access.
- If a queue action fails, inspect `docker compose logs bot`; the reason remains in the audit log.
- If an audit does not arrive, confirm `AUDIT_LOG_CHANNEL_ID` and bot channel permissions.
- Never put the Discord token, Steam key, or OAuth secret in frontend files.

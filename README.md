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

## Tray Exe Build (.NET 8 on Linux)

The Windows tray application (`tray/dist/phoenix_tray.exe`) is a native .NET 8 WinForms app, built on Linux during deploy using the .NET SDK in a Docker container. This avoids needing a Windows machine in the pipeline and reduces SmartScreen flagging risk.

### How It Works

- On `docker compose up -d --build`, the `tray-build` service runs with base image `mcr.microsoft.com/dotnet/sdk:8.0`
- It restores .NET dependencies, compiles, runs tests, and publishes a self-contained Windows exe
- Output: `./tray/dist/phoenix_tray.exe` is bind-mounted into the `api` container (read-only) for download
- Tests must pass; if any test fails, the build fails and the api will serve the previous exe (if any)

### Local Build Options

**With local .NET SDK (faster):**

```powershell
./tray-dotnet/build.ps1
# Publishes to ./tray/dist/phoenix_tray.exe
```

**Via Docker Compose (no .NET required):**

```powershell
./tray-dotnet/build.ps1 -Docker
# or
docker compose up --build tray-build
```

Then check logs:

```bash
docker compose logs tray-build
```

### Files

- `tray-dotnet/Dockerfile` – .NET SDK 8.0 builder image
- `tray-dotnet/PhoenixTray/` – C# WinForms app source
- `tray-dotnet/PhoenixTray.Tests/` – xUnit test project
- `tray-dotnet/build.ps1` – Local build script (auto-detects .NET SDK)
- `tray/dist/` – gitignored; contains the built exe (written on deploy)

### Build Process

1. Restore NuGet packages for Windows (win-x64 runtime)
2. Run full xUnit test suite (must pass)
3. Publish as self-contained single-file exe:
   - `PublishSingleFile=true` (combines all assemblies)
   - `EnableCompressionInSingleFile=true` (reduces size)
   - `EnableWindowsTargeting=true` (targets Windows APIs)
   - `IncludeNativeLibrariesForSelfExtract=false` (avoids self-extracting on first run)
4. Atomic write: temp file + mv (handles interruption gracefully)

### Troubleshooting

If the exe fails to build:

1. Check `docker compose logs tray-build` for the full error
2. Verify tests pass: run `dotnet test tray-dotnet` locally (requires .NET 8 SDK)
3. If the base image has issues, verify `mcr.microsoft.com/dotnet/sdk:8.0` is available
4. The api will still serve the previous exe (if any) even if tray-build fails

### Config & State Files

The tray app keeps config and state in Windows user profile:

- `%APPDATA%\PhoenixTray\config.json` – token, api_base, log_path, paused, base_url
- `%APPDATA%\PhoenixTray\state.json` – offset, gmod_pid, rules, autostart flag
- `%APPDATA%\PhoenixTray\crash.log` – exception logs (if any)

Existing paired users keep working with no migration needed.

## Tray Protocol

The tray app streams game console output to the server, replacing the browser's console.log file picker as the primary input source. The browser picker can also ingest; tray and browser feed the same server pipeline.

### Console Ingestion (`POST /api/member/console-ingest`)

**What the tray sends:**

```json
{
  "sent_at": 1730000000,
  "rules_version": "abc123def456",
  "lines": [
    { "at": 1729999980, "text": "Scanner 2 was tripped by Alice (Cop)." },
    { "at": 1729999990, "text": "[Printer] You withdrew $25,000" },
    { "at": 1730000000, "text": "[DarkRP] You gave Bob $50,000" }
  ]
}
```

**Fields:**
- `sent_at` (required, unix seconds): current time when batch is posted (used to measure line age if tray PC clock is wrong)
- `rules_version` (required, string): last server CONSOLE_RULES version seen; tray polls `/api/member/console-filter-rules` to stay current
- `lines` (required, array of objects): raw console.log lines, max 500 per batch
  - `at` (required, unix seconds): when the tray read the line from the file (or PC clock if file has no timestamps)
  - `text` (required, string): the console line itself, max 1000 chars

**Parser (backend/app/game_alerts.py):**
The server parses each line and returns `{"kind": "...", "info": {...}}`:
- **scanner**: `Scanner {num} was tripped by {who} ({job})`
- **territory**: `Your gang territory {name} is being captured!`
- **turfwar**: `TURF WAR started for {name}`
- **turf_won**: `{gang} won the turf battle for {territory}`
- **withdrawal**: `[Printer] You withdrew ${amount}` (printer) OR `[DarkRP] +{amount}$` (bot rack)
- **payment**: `[DarkRP] You gave {name} ${amount}` (give) OR `[DarkRP] You have donated ${amount} to {name}` (tip)
- **kill**: `{killer} killed {victim} using {weapon}`
- **sit**: `PO_SIT_TAKEN` (exact match after trim; staff keybind)
- **event_start**, **event_join**, **event_locked**, **event_leave**, **event_end**: in-game event lifecycle tracking
- **Endpoint**: `GET /api/member/events/recent` (cookie auth) returns events with joined/left arrays and timestamps
- **Table**: `event_log` (id, kind, event_name, player, at, reporter_id, created_at)

**Response:**
```json
{
  "saved": 3,
  "dup": 1,
  "ignored": 0,
  "rules_version": "abc123def456",
  "by_kind": {
    "withdrawal": {"saved": 2, "dup": 0, "ignored": 0},
    "payment": {"saved": 1, "dup": 1, "ignored": 0}
  },
  "events": [
    {
      "kind": "withdrawal",
      "text": "Withdrew $500 from printer",
      "status": "saved",
      "info": {"amount": 500, "src": "printer"},
      "at": 1730000000
    }
  ]
}
```
- `saved`: lines successfully stored as new events
- `dup`: lines matching recent events (dedup window prevents double-posting)
- `ignored`: lines that don't parse or are too old (>14 days)
- `rules_version`: server's current version; if tray version is older, it should refetch rules
- `by_kind`: per-kind counters
- `events[]`: one `{kind, text, status, info, at}` per line. `status` is `saved`, `dup`, `ignored`, `history`, `old`, or `tray`. `text` is human-readable.

**Browser route:** `POST /api/member/log-ingest` (cookie auth, not Bearer) is the browser's equivalent of `console-ingest`. Same request body, same response structure, plus `tray: bool` telling whether the tray is currently active.

**Filter rules:** `GET /api/member/console-filter-rules` accepts both Bearer (tray) and cookie (browser) authentication. The browser uses these rules to filter console lines before sending; if the rules fetch fails, all lines are sent.

#### Tray-wins rule

When the tray is active (heartbeat within 90s and state "connected"), the browser picker can still parse and return events, but does not store them (status `tray`). This prevents double-counting when both are running.

Dedup between the tray and picker is safe: server-side dedup keys ensure the same line is only stored once, even if sent twice.

### Payout Round State (server-owned)

Payouts are now tracked server-side, replacing browser localStorage. The tray forwards withdrawal and payment console lines; the server manages payout round state.

**Rounds open implicitly:** the first withdrawal, payment, or `set-amount` call creates a round. There is no separate "start" step. The tray and browser can both trigger withdrawals and payments; all are collected in one round.

**Set copied /give amount:** `POST /api/member/payout-round/set-amount`
- Body: `{ "amount": int (>=1), "tax_rate": int (0-100), "share": bool }`
- If no round is open, the server creates one.

**Get round state:** `GET /api/member/payout-round`
- Response:
  ```json
  {
    "id": 123,
    "tax_rate": 0,
    "copied_amount": 50000,
    "withdrawals": [
      { "ts": 1730000000000, "amount": 25000, "src": "printer" }
    ],
    "payments": [
      { "ts": 1730000010000, "name": "Bob", "amount": 50000 }
    ]
  }
  ```

**Close round:** `POST /api/member/payout-round/close`
- Saves the round to history; the next withdrawal, payment, or `set-amount` creates a new round

**Request re-read:** `POST /api/member/payout-round/request-re-read`
- Sets a flag on the current payout round asking the tray to re-read the entire console.log
- Response: `{ "re_read_requested_at": 1730000000000 }`
- **Tray contract** (tray holds a Bearer console token, so the flag rides the heartbeat, not the cookie-auth payout-round route):
  1. `POST /api/member/console-heartbeat` returns `{ "ok": true, "re_read": bool }`
  2. When `re_read: true`, tray resets its log offset to 0 and re-reads the entire file in 1MB / 500-line chunks, posting to `/api/member/console-ingest` as usual
  3. When done, tray sends `re_read_done: true` in its next heartbeat body; server clears the flag (idempotent, flag persists until acked so it survives tray restarts and round close)
- **History lines** (older than the 60s live window) are stored but not posted to Discord, and not counted in the current payout round.

### CONSOLE_RULES Versioning

If you add new line types (e.g., a new event format from a mod), update `CONSOLE_RULES` in `backend/app/game_alerts.py`. The hash changes automatically; the server sends the new version in every `/api/member/console-ingest` response. Tray clients cache rules and refetch when version changes.

### Legacy Python Tray (`tray/`)

The Python tray already implements:
- **Tailer**: detects file reset (offset > size), reads new lines, handles UTF-8 boundaries
- **Sender**: batches lines, includes `at` timestamp per line, retries with exponential backoff (2–60 sec)
- **Filtering**: downloads rules from server, only sends lines matching patterns (case-sensitive)
- **Offset commit**: saves file position to server via `GET/PUT /api/member/log-cursor` after batch succeeds, auto-backfills on reconnect

### .NET Tray (`tray-dotnet/`, being implemented)

The .NET rewrite must implement the same contract:
1. Poll for new console.log lines (e.g., 400ms intervals)
2. Detect file reset (offset > size), reset to 0
3. Fetch CONSOLE_RULES from `GET /api/member/console-filter-rules`
4. Filter lines by substring match (case-sensitive)
5. Batch lines and POST to `/api/member/console-ingest`
6. Include `at` (line read time, unix seconds) and `sent_at` (current time when posting, unix seconds)
7. Commit file offset to server via `PUT /api/member/log-cursor` after successful batch
8. Retry failed batches with exponential backoff
9. Re-fetch rules when server version changes
10. Handle 401 (re-pair) and 422 (dropped batch) without retry

### Voice Window (tray-dotnet only)

- The tray app has a "Voice" context menu item that opens a small non-blocking window.
- The Voice window shows human-readable events organized by category: Combat (kills), Rounds (payout round status), Withdrawals, Payments, Territory/Turf, Scanners, Sits, Other.
- No raw logs or debug output, only parsed data from the server's pipeline (the `events[]` of each ingest response).
- The window holds the latest 200 events and updates live while open.
- Style: dark Phoenix theme, ember orange accents, single instance (re-opens if closed).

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

## Automatic deployment (GitHub Actions)

Every push to the `production` branch redeploys the website and the bot. The workflow (`.github/workflows/deploy.yml`) runs on a self-hosted GitHub Actions runner installed on the production VM, so no inbound port or SSH access is needed. It works with the Cloudflare Tunnel setup.

### Release flow

1. Work on a feature branch and open a pull request into `main`.
2. When `main` is ready to ship, open a pull request from `main` into `production` and merge it.
3. The **Deploy production** workflow runs `scripts/deploy.sh` on the server:
   - resets the server checkout to `origin/production`;
   - rebuilds and restarts the stack with `docker compose up -d --build`;
   - waits for `/api/health` (the API applies database migrations when it starts);
   - checks that the bot container is running;
   - checks the public site through Cloudflare (`PUBLIC_APP_URL/api/health`), so a dead tunnel fails the deploy.

   The Cloudflare tunnel (`cloudflared`) is never recreated by a deploy, only started if it is stopped. Keep `CLOUDFLARE_TUNNEL_TOKEN` in the server's `.env`; if you change it, apply it with `docker compose up -d --force-recreate cloudflared`.
4. Every release bumps `VERSION` and adds `changelog/<version>.md` in monkey language (emoji, short steps, Discord markdown). When the bot starts it posts each changelog entry not yet posted, oldest first, once, to the **Changelog** channel (Settings; falls back to Officer announcements). The bot needs Send Messages and Embed Links there. A test fails if `VERSION` has no matching changelog file.
5. Follow the run in the repository's **Actions** tab. A failed deploy shows the API, bot and web logs.

To redeploy without a code change, open **Actions → Deploy production → Run workflow**. To roll back, revert the change on `production`; the revert push deploys the previous code.

The bot and website restart during a deploy, so expect roughly 10–20 seconds of downtime.

### One-time server setup

Run these steps on the production VM as the user that will run the runner (for example `deploy`):

1. Give that user Docker access: `sudo usermod -aG docker deploy`, then log out and back in.
2. Clone the repository where the stack lives and switch it to `production`:

   ```sh
   sudo mkdir -p /opt/phoenix-order && sudo chown deploy: /opt/phoenix-order
   git clone https://github.com/<owner>/phoenix-order.git /opt/phoenix-order
   cd /opt/phoenix-order && git checkout production
   ```

   For a private repository, use a deploy key or a fine-grained token with read access so `git fetch` works without a prompt.
3. Put the production `.env` in `/opt/phoenix-order/.env`. It is never committed and the deploy never touches it.
4. In GitHub, open **Settings → Actions → Runners → New self-hosted runner**, choose **Linux**, and run the commands it shows in a separate folder (for example `~/actions-runner`). When `./config.sh` asks for labels, add `phoenix-production`.
5. Install the runner as a service so it survives reboots:

   ```sh
   cd ~/actions-runner
   sudo ./svc.sh install deploy
   sudo ./svc.sh start
   ```

6. If the stack is not in `/opt/phoenix-order`, set a repository variable under **Settings → Secrets and variables → Actions → Variables**: `DEPLOY_PATH` = the folder that contains `docker-compose.yml`.

### Recommended repository settings

- **Branch protection on `production`** (Settings → Branches): require a pull request, so nothing reaches production without a review.
- **Environment `production`** (Settings → Environments, created on the first run): add required reviewers if every deploy should be approved by hand.
- **Keep the repository private.** On a public repository, pull requests from forks can run code on a self-hosted runner. If the repository must be public, require approval for workflows from outside collaborators (Settings → Actions → General).

## Troubleshooting

- If OAuth rejects a user, confirm they are in the guild, member sync has completed, and their configured rank has staff access.
- If a queue action fails, inspect `docker compose logs bot`; the reason remains in the audit log.
- If an audit does not arrive, confirm `AUDIT_LOG_CHANNEL_ID` and bot channel permissions.
- Never put the Discord token, Steam key, or OAuth secret in frontend files.
- If a deploy job stays queued, the runner is offline: check `sudo ./svc.sh status` in the runner folder on the VM.
- If a deploy fails on `git fetch`, the server checkout cannot reach GitHub: check the deploy key or token.

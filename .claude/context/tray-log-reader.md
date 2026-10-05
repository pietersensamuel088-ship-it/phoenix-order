# Tray Log Reader Context

## Goal
Windows Python tray app (PyInstaller exe + source) that:
- Runs always-on
- Detects GMod running (gmod.exe, hl2.exe)
- Tails garrysmod/console.log
- Sends only filtered lines to backend
- Bypasses browser's C drive access limitation

## Current State
- Browser: web/src/member/alerts/store.ts (FSA API), tail.worker.ts, engine.ts (parsing)
- Backend: backend/app/main.py endpoints /api/member/game-alerts, /member/game-kills, /member/game-history
- Backend parser: backend/app/game_alerts.py (dedup/merging across members)
- Tests: backend/tests/test_game_alerts.py, web/src/test/alerts.test.tsx

## User Decisions (locked in)
- Tech: pystray + psutil, PyInstaller for exe, Python source kept
- Parsing: backend only (single source of truth)
- Client: fetches filter rules from backend, sends only matching lines to new endpoint
- Rules: versioned, refetched periodically (exe needs no update)
- Compatibility: keep existing browser flow working (server dedup handles duplicates)
- Distribution: exe + source

## Design Points to Implement

### Tray App Core
- gmod.exe/hl2.exe detection via psutil polling (tail only while running)
- Resume with own byte offset, handle log rotation on GMod restart
- Find console.log via Steam registry/libraryfolders.vdf, manual path override in config
- Tray icon states: waiting for GMod, connected, error
- Menu: pair/enter token, pause, open log folder, start with Windows, quit

### Authentication & Backend
- Pairing token per member (Phoenix-styled UI on website member page)
- Token sent as Bearer auth, only for new ingest/rules endpoints
- Backend token model + member-auth dependency accepting Bearer only for these endpoints
- Tokens: revocable, regenerable, hashed storage
- Rate limiting and payload size limits at auth boundary

### New Backend Endpoints
- GET /api/member/console-filter-rules (or similar) - returns filter patterns/regexes
- POST /api/member/console-ingest - receives batched console.log lines, parses via backend parser, feeds to store_game_alert/store_kill/dedup paths

### Client Structure
- New top-level folder: `tray/` with README and build script
- Config file for manual log path override
- Filtering logic (prefilter before sending)
- Tailing logic with offset tracking

## Tests Needed
- Backend: new endpoints, token auth, parser reuse, dedup with tray-sent events
- Client: filtering logic, tailing, offset tracking
- Security: token generation, hashing, revocation flow

## Branch
feature/tray-log-reader (off main)

## Status
Ready for architect → coder → tester → reviewer pipeline.

## Architect Design (locked)
- Token: "po_"+secrets.token_urlsafe(32); store sha256 hex in Member.console_token_hash (unique idx, migration 0017) + console_token_created_at. sha256 not bcrypt: 256-bit random token, indexed equality lookup. Regenerate = overwrite (old revoked); DELETE = null. Plaintext shown once.
- Routes (main.py): POST/DELETE/GET /api/member/console-token (cookie member_user). console_member dep: Authorization Bearer -> sha256 -> Member where hash match & left_at null, else 401; used ONLY by console-filter-rules + console-ingest. rate_limit_key: Bearer -> "console:{hash[:16]}". Ingest 60/min, rules 30/min; Content-Length >256KB -> 413.
- GET console-filter-rules -> {"version":RULES_VERSION,"contains":[...]} (case-sensitive substrings: "was tripped by","Your gang territory","TURF WAR","won the turf battle"," killed ","PO_SIT_TAKEN"); ETag=version, If-None-Match -> 304. Constants in game_alerts.py.
- POST console-ingest body: {sent_at, rules_version, lines:[{at, text<=1000}] max 500}. Server: game_alerts.parse_line (port of engine.ts parseLine; payouts/withdrawals ignored, browser-only). age=sent_at-at (clock-skew safe); age<=60s -> live (at=None, bot posts) else history at=now-age (HISTORY_MAX_AGE drop). Reuse store_game_alert/store_kill via store_event helper extracted from report_game_history. Response {saved,dup,ignored,rules_version}.
- Tray layout: tray/phoenix_tray/{main.py (pystray icon+menu, PIL-drawn icon: grey waiting/ember connected/red error), detector.py (psutil poll 5s for gmod.exe/hl2.exe; log path: config override -> running proc exe dir walk-up to garrysmod/console.log -> winreg HKCU\Software\Valve\Steam SteamPath + steamapps/libraryfolders.vdf "path" regex -> */steamapps/common/GarrysMod/garrysmod/console.log), tailer.py, config.py, filtering.py, sender.py}, tray/tests/, tray/README.md, tray/requirements.txt (pystray, pillow, psutil, pyinstaller), tray/build.ps1 (pyinstaller --onefile --noconsole).
- Files: %APPDATA%\PhoenixTray\config.json {token, api_base, log_path|null, paused}; state.json {path, offset, size_seen}. First run: offset=EOF (no backlog flood). Rotation: size<offset or new GMod pid -> offset 0. Read up to last "\n" only; decode utf-8 errors=replace.
- Offset saved ONLY after 2xx for the batch's end_offset (no loss on crash/outage). Sender: flush every 2s or 200 lines; network/5xx/429 -> exp backoff 2s..60s (Retry-After honored), lines stay in memory deque(maxlen 5000) ponytail: oldest dropped past that; 401 -> error state "re-pair", stop; 413/422 -> drop batch, log.
- Rules refetch: startup, when ingest rules_version != local, menu "Refresh rules". No periodic poll needed. Cache last rules in state.json for offline start.
- Menu: Pair (tk simpledialog paste token), Pause/Resume, Refresh rules, Open log folder, Start with Windows (HKCU\...\Run via winreg), Quit.
- Dedup: tray+browser same member -> same dedup_key, merges (sit window 20s covers both). No backend dedup change.
- Tests: backend/tests/test_console_ingest.py (token gen/hash/regen/revoke, bearer rejected on other routes, cookie rejected on console routes, ingest live vs history, tray+browser dup, 413/422 limits, parse_line parity samples); tray/tests/test_tray.py (filtering, tail offset/rotation/partial line, vdf path parse, offset commit only on success).

## Parallel Slices
- **A, backend**: models.py, migration 0017, game_alerts.py, main.py, test_console_ingest.py. Check: pytest passes.
- **B, web pairing card**: index.tsx and alerts.test.tsx. Check: vitest passes.
- **C, tray**: tray/**. Check: pytest tray/tests passes and exe builds.
- Merge order: A, then B, then C.

## Coder Status
Pending: A (backend), B (web), C (tray) in parallel.

## Slice A (backend) done
Modified: backend/app/{models,game_alerts,main}.py. Created: migrations/versions/0017_console_token.py, backend/tests/test_console_ingest.py. pytest backend/tests: all pass. Blockers: none. Notes: 413 via Content-Length header only (chunked bodies not checked); ETag sent quoted; token POST rate-limited 10/min; store_event(db,kind,info,reporter,at) shared with game-history.

## Slice B (web) done
Modified: web/src/member/alerts/index.tsx (TrayTokenCard, uses GET/POST/DELETE /member/console-token), web/src/test/alerts.test.tsx (+4 tests). vitest: 82/82 pass, tsc clean. Blockers: none.

## Slice C (tray) done
Created: tray/{requirements.txt,README.md,build.ps1,.gitignore}, tray/phoenix_tray/{__init__,config,detector,tailer,filtering,sender,main}.py, tray/tests/test_tray.py. pytest tray/tests: 6 pass. build.ps1: OK, tray/dist/phoenix_tray.exe. Blockers: none. Notes: default api_base https://phoenix.sa1nt.xyz (edit config.json); run from tray/ via `python -m phoenix_tray.main`; stdlib urllib (no requests); GUI/tray not smoke-run.

## Tester results
- backend test_console_ingest.py: 10 passed. backend/tests full: 300 passed, 0 failed (existing alerts tests unchanged, browser flow OK).
- web vitest run: 10 files, 82/82 passed (TrayTokenCard tests included).
- tray pytest: 6/6 passed.
- Live integration smoke (uvicorn + tray exe + mock log): NOT run (needs DB, member cookie login, pystray GUI). Covered only by unit/TestClient tests. Not a failure; manual smoke recommended.

## Review fixes (coder)
Applied all 5. 1: rate_limit_key Bearer only on /api/member/console-*, extra 120/min per-IP limit on both console routes, test_bearer_keys_only_console_routes. 2: web/nginx.conf `location = /api/member/console-ingest` client_max_body_size 256k, ConsoleIngest extra=forbid (header check kept). 3: sender.add truncates to 1000, test added. 4: tailer reads max 1 MB/call. 5: no-redirect opener in sender.http + config load raises ValueError on non-https/non-localhost api_base (test added). Results: backend 301 passed, tray 7 passed. Blockers: none. Note: config ValueError at startup is uncaught in main.py (crashes with message).

## Review round 2 fixes (coder)
M1 urlparse host check + test (localhost.evil.com rejected). L1 exact console paths in rate_limit_key. L2 tailer skips 1MB chunk with no newline. L3 3xx -> sender.error "bad api_base", tray label "Redirect blocked". L4 App catches config ValueError, sticky error icon "Configuration error: ..." (no 5s timer; fix config + restart). H1 FIXED: X-Forwarded-For in both nginx locations, --proxy-headers --forwarded-allow-ips=* in backend/Dockerfile AND docker-compose.yml (compose overrides CMD), ponytail comment. Tests: pytest backend tray = 308 passed. No new tests for L2/L3/L4 beyond M1.

## Review round 3 fixes (coder)
H1 Cloudflare: nginx server block set_real_ip_from 172.16.0.0/12 + 10.0.0.0/8, real_ip_header CF-Connecting-IP (XFF $remote_addr now real IP). L4: pair()/toggle_pause() return early if cfg_error. Tests: pytest backend tray = 308 passed. Ready to merge.

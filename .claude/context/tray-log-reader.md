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
Build complete. Post-orchestrator fixes applied (autostart + menu links). Ready for testing and merge.

## Architect Design (locked)
- Token: "po_"+secrets.token_urlsafe(32); store sha256 hex in Member.console_token_hash (unique idx, migration 0017) + console_token_created_at. sha256 not bcrypt: 256-bit random token, indexed equality lookup. Regenerate = overwrite (old revoked); DELETE = null. Plaintext shown once.
- Routes (main.py): POST/DELETE/GET /api/member/console-token (cookie member_user). console_member dep: Authorization Bearer -> sha256 -> Member where hash match & left_at null, else 401; used ONLY by console-filter-rules + console-ingest. rate_limit_key: Bearer -> "console:{hash[:16]}". Ingest 60/min, rules 30/min; Content-Length >256KB -> 413.
- GET console-filter-rules -> {"version":RULES_VERSION,"contains":[...]} (case-sensitive substrings: "was tripped by","Your gang territory","TURF WAR","won the turf battle"," killed ","PO_SIT_TAKEN"); ETag=version, If-None-Match -> 304. Constants in game_alerts.py.
- POST console-ingest body: {sent_at, rules_version, lines:[{at, text<=1000}] max 500}. Server: game_alerts.parse_line (port of engine.ts parseLine; payouts/withdrawals ignored, browser-only). age=sent_at-at (clock-skew safe); age<=60s -> live (at=None, bot posts) else history at=now-age (HISTORY_MAX_AGE drop). Reuse store_game_alert/store_kill via store_event helper extracted from report_game_history. Response {saved,dup,ignored,rules_version}.
- Tray layout: tray/phoenix_tray/{main.py (pystray icon+menu, PIL-drawn icon: grey waiting/ember connected/red error), detector.py (psutil poll 5s for gmod.exe/hl2.exe; log path: config override -> running proc exe dir walk-up to garrysmod/console.log -> winreg HKCU\Software\Valve\Steam SteamPath + steamapps/libraryfolders.vdf "path" regex -> */steamapps/common/GarrysMod/garrysmod/console.log), tailer.py, config.py, filtering.py, sender.py}, tray/tests/, tray/README.md, tray/requirements.txt (pystray, pillow, psutil, pyinstaller), tray/build.ps1 (pyinstaller --onefile --noconsole).
- Files: %APPDATA%\PhoenixTray\config.json {token, api_base, log_path|null, paused, base_url|null}; state.json {path, offset, size_seen, gmod_pid, last_rules_version, rules, autostart_enabled_on_first_run}. First run: offset=EOF (no backlog flood). Rotation: size<offset or new GMod pid -> offset 0. Read up to last "\n" only; decode utf-8 errors=replace.
- Offset saved ONLY after 2xx for the batch's end_offset (no loss on crash/outage). Sender: flush every 2s or 200 lines; network/5xx/429 -> exp backoff 2s..60s (Retry-After honored), lines stay in memory deque(maxlen 5000) ponytail: oldest dropped past that; 401 -> error state "re-pair", stop; 413/422 -> drop batch, log.
- Rules refetch: startup, when ingest rules_version != local, menu "Refresh rules". No periodic poll needed. Cache last rules in state.json for offline start.
- Menu: Pair (tk simpledialog paste token), Pause/Resume, Refresh rules, Open log folder, Open Member site (webbrowser.open /member), Open Staff site (webbrowser.open /command-center), Start with Windows (HKCU\...\Run via winreg), Quit.
- Autostart: On FIRST RUN (state.json autostart_enabled_on_first_run flag), auto-enable registry entry (no user prompt). Menu toggle allows disable/re-enable. Icon.run(setup=...) keeps initial minimized state.
- Dedup: tray+browser same member -> same dedup_key, merges (sit window 20s covers both). No backend dedup change.
- Tests: backend/tests/test_console_ingest.py (token gen/hash/regen/revoke, bearer rejected on other routes, cookie rejected on console routes, ingest live vs history, tray+browser dup, 413/422 limits, parse_line parity samples); tray/tests/test_tray.py (filtering, tail offset/rotation/partial line, vdf path parse, offset commit only on success).

## BUILD SUMMARY
**Slice A (backend)**: All endpoints, token model, auth, rate-limiting. DONE.
**Slice B (web)**: TrayTokenCard component. DONE.
**Slice C (tray)**: Core app logic, detector, tailer, sender. DONE.
**Post-orchestrator fixes**: Autostart by default on first run, menu items for member/staff sites, base_url config. DONE.

## Files Changed Previous
**Config**: tray/phoenix_tray/config.py (added base_url to DEFAULT_CONFIG, autostart_enabled_on_first_run to DEFAULT_STATE, validation).
**Main**: tray/phoenix_tray/main.py (added _enable_autostart_first_run(), get_base_url(), open_member_site(), open_staff_site(), menu items, Icon.run(setup=...) for initial minimize).

## NEW TASK: Tray Exe Download Feature

### Specification (locked-in)
Implement tray exe download:
1. **Backend Endpoint** GET /api/member/download-tray-app: Auth cookie, serve tray/dist/phoenix_tray.exe, Content-Disposition attachment, 404 if missing
2. **Web UI**: Add download button in TrayTokenCard, Phoenix theme, renders if authenticated
3. **Build**: Update build.ps1 to copy exe to tray/dist/phoenix_tray.exe; Update docker-compose.yml for TRAY_EXE_PATH mount
4. **Tests**: Backend auth/404/Content-Disposition; Web button render/href; Tray build creates exe

### Constraints
- Branch feature/tray-log-reader (no push to main)
- Stdlib/framework only (FastAPI FileResponse)
- No new dependencies

### Findings (append after work)
[coder]: 
[tester]:

[coder] download feature files: backend/app/main.py (GET /api/member/download-tray-app, FileResponse, TRAY_EXE_PATH env else tray/dist), web/src/member/alerts/index.tsx (Download button, LuDownload), tray/build.ps1 (ensure dist/phoenix_tray.exe), docker-compose.yml (api: TRAY_EXE_PATH env + ./tray/dist:/tray_dist:ro mount).

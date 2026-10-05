# Phoenix Tray

Windows tray app: watches GMod, tails `garrysmod/console.log`, sends only rule-matching lines to the Phoenix backend.

## Use
1. In the website member page (Game Alerts), generate a tray token.
2. Run `phoenix_tray.exe` (or `python -m phoenix_tray.main` from `tray/`), tray menu -> Pair, paste token.
3. Start GMod. Icon: grey = waiting, orange = connected, red = error (e.g. re-pair).

Config/state: `%APPDATA%\PhoenixTray\config.json` (`token`, `api_base`, `log_path`, `paused`) and `state.json`.
Set `log_path` if the console.log is not auto-found. GMod needs `-condebug` launch option.

## Build
```
python -m pip install -r requirements.txt && python -m pytest tray/tests && cd tray && powershell build.ps1
```
Exe: `tray/dist/phoenix_tray.exe`.

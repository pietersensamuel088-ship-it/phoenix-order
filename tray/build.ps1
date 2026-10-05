$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot
python -m PyInstaller --onefile --noconsole --name phoenix_tray --paths . --distpath dist --workpath build --specpath build phoenix_tray/main.py

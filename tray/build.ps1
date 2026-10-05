$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot
python -m PyInstaller --onefile --noconsole --name phoenix_tray --paths . --distpath dist --workpath build --specpath build phoenix_tray/main.py
New-Item -ItemType Directory -Force dist | Out-Null
if (-not (Test-Path dist/phoenix_tray.exe)) { Copy-Item (Get-ChildItem -Recurse -Filter phoenix_tray.exe | Select-Object -First 1).FullName dist/phoenix_tray.exe }

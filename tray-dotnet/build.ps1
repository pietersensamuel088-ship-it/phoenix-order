param([switch]$Docker)

if ($Docker) {
    Write-Host "Building via Docker Compose..."
    docker compose up --build tray-build
} else {
    if (-not (Get-Command dotnet -ErrorAction SilentlyContinue)) {
        Write-Host "dotnet not found. Falling back to Docker."
        docker compose up --build tray-build
    } else {
        Write-Host "Building locally with dotnet..."
        dotnet publish tray-dotnet/PhoenixTray -c Release -r win-x64 `
          -p:PublishSingleFile=true `
          -p:EnableCompressionInSingleFile=true `
          -p:EnableWindowsTargeting=true `
          -p:IncludeNativeLibrariesForSelfExtract=false `
          -o ./tray/dist
        Write-Host "Exe written to ./tray/dist/phoenix_tray.exe"
    }
}

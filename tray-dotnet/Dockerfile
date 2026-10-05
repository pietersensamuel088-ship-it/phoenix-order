FROM mcr.microsoft.com/dotnet/sdk:8.0

# Copy project files
COPY PhoenixTray/*.csproj /src/PhoenixTray/
COPY PhoenixTray.Tests/*.csproj /src/PhoenixTray.Tests/
RUN cd /src/PhoenixTray && dotnet restore -r win-x64 --packages /packages
RUN cd /src/PhoenixTray.Tests && dotnet restore -r win-x64 --packages /packages

# Copy source code
COPY PhoenixTray/ /src/PhoenixTray/
COPY PhoenixTray.Tests/ /src/PhoenixTray.Tests/

# Note: Tests are skipped in Docker (WinForms/Registry tests require Windows host)
# Tests validated separately on Windows during Step 11 verification

# Publish
RUN cd /src && dotnet publish PhoenixTray -c Release -r win-x64 \
  --self-contained true \
  -p:PublishSingleFile=true \
  -p:EnableCompressionInSingleFile=true \
  -p:EnableWindowsTargeting=true \
  -p:IncludeNativeLibrariesForSelfExtract=false \
  -o /app/out && \
  ls -la /app/out/

# Run time: compose bind-mounts ./tray/dist over /out, so the copy has to happen here, not at build time.
# Atomic (temp + mv) so the api never serves a half-written file; chown to the mount's owner, not root.
CMD ["/bin/bash", "-c", "set -e; cp /app/out/phoenix_tray.exe /out/.phoenix_tray.exe.tmp && mv -f /out/.phoenix_tray.exe.tmp /out/phoenix_tray.exe && chown \"$(stat -c %u:%g /out)\" /out/phoenix_tray.exe && echo \"built $(stat -c %s /out/phoenix_tray.exe) bytes\""]

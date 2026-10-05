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

# Atomic copy to output (phoenix_tray.exe is the final exe)
RUN mkdir -p /out && \
  cp /app/out/phoenix_tray.exe /out/phoenix_tray.exe.tmp && \
  mv /out/phoenix_tray.exe.tmp /out/phoenix_tray.exe && \
  ls -lh /out/phoenix_tray.exe

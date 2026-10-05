FROM tobix/pywine:3.12@sha256:e1c1d41a8b64616ac838aed8908a75b8f6838337533fe2484a7bb6871a8403cc
WORKDIR /src
COPY requirements.txt .
RUN wine python -m pip install --no-cache-dir -r requirements.txt \
 && wine python -c "import tkinter, pystray, PIL, psutil; print('imports ok')"
COPY phoenix_tray/ phoenix_tray/
CMD ["/bin/bash", "-c", "set -e; wine python -m PyInstaller --onefile --noconsole --name phoenix_tray --paths . --distpath /tmp/out --workpath /tmp/build --specpath /tmp/build phoenix_tray/main.py && test -f /tmp/out/phoenix_tray.exe && cp /tmp/out/phoenix_tray.exe /out/.phoenix_tray.exe.tmp && mv -f /out/.phoenix_tray.exe.tmp /out/phoenix_tray.exe && chown \"$(stat -c %u:%g /out)\" /out/phoenix_tray.exe && echo \"built $(stat -c %s /out/phoenix_tray.exe) bytes\""]

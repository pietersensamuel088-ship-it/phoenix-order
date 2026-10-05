import os
import subprocess
import sys
import threading
import time
import webbrowser

import pystray
from PIL import Image, ImageDraw

from phoenix_tray import config, detector, filtering, sender, tailer

COLORS = {"waiting": (128, 128, 128), "connected": (255, 106, 0), "error": (210, 30, 30)}
RUN_KEY = r"Software\Microsoft\Windows\CurrentVersion\Run"
DEFAULT_API = "https://phoenix.sa1nt.xyz"  # ponytail: hardcoded default, user can edit config.json


def make_icon(state: str) -> Image.Image:
    img = Image.new("RGBA", (64, 64), (0, 0, 0, 0))
    ImageDraw.Draw(img).ellipse((6, 6, 58, 58), fill=COLORS[state])
    return img


class App:
    def __init__(self):
        try:
            self.cfg, self.cfg_error = config.load_config(), None
        except ValueError as e:  # --noconsole: surface it in the tray instead of dying silently
            self.cfg, self.cfg_error = dict(config.DEFAULT_CONFIG), str(e)
        self.st = config.load_state()
        self.read = {"path": self.st["path"], "offset": self.st["offset"], "gmod_pid": self.st["gmod_pid"]}
        self.state, self.label = "waiting", "Starting"
        self.sender = None
        self.pid = self.log = None
        self.stop = threading.Event()
        self.lock = threading.Lock()
        self.icon = pystray.Icon("phoenix_tray", make_icon("waiting"), "Phoenix Tray", self.menu())
        if self.cfg_error:
            self.set("error", f"Configuration error: {self.cfg_error}")
        # Auto-enable autostart on first run
        if not self.st.get("autostart_enabled_on_first_run"):
            self._enable_autostart_first_run()

    def _enable_autostart_first_run(self):
        """On first run, automatically enable autostart without user interaction."""
        if not self.autostart_on():
            self.toggle_autostart()
        self.st["autostart_enabled_on_first_run"] = True
        config.save_state(self.st)

    # --- backend ---
    def api(self, path):
        return (self.cfg["api_base"] or DEFAULT_API).rstrip("/") + path

    def get_base_url(self) -> str:
        """Get the website base URL for opening member/staff sites."""
        if self.cfg.get("base_url"):
            return self.cfg["base_url"].rstrip("/")
        # Fallback: infer from api_base if not set
        api_base = self.cfg.get("api_base") or DEFAULT_API
        # Extract protocol and host from api_base
        if "://" in api_base:
            parts = api_base.split("://", 1)
            proto = parts[0]
            host_path = parts[1].split("/", 1)[0]
            return f"{proto}://{host_path}"
        return DEFAULT_API

    def fetch_rules(self):
        if not self.cfg["token"]:
            return
        status, _, body = sender.http("GET", self.api("/api/member/console-filter-rules"), self.cfg["token"])
        if status == 200 and body:
            self.st["rules"], self.st["last_rules_version"] = body, body.get("version")
            config.save_state(self.st)
            if self.sender:
                self.sender.rules_version = body.get("version")
        elif status == 401:
            self.set("error", "Token rejected - re-pair")

    def commit(self, offset):
        self.st.update(path=self.read["path"], offset=offset, gmod_pid=self.read["gmod_pid"])
        config.save_state(self.st)

    def new_sender(self):
        self.sender = sender.Sender(self.cfg["api_base"] or DEFAULT_API, self.cfg["token"], self.commit, self.st["last_rules_version"])

    # --- status ---
    def set(self, state, label):
        self.state, self.label = state, label
        self.icon.icon, self.icon.title = make_icon(state), f"Phoenix Tray: {label}"

    # --- worker ---
    def loop(self):
        last_detect = 0.0
        while not self.stop.wait(1):
            try:
                with self.lock:
                    if time.time() - last_detect >= 5:
                        last_detect = time.time()
                        self.pid, self.log = detector.detect(self.cfg)
                    self.tick()
            except Exception as e:  # keep the worker alive
                self.set("error", f"{type(e).__name__}: {e}")

    def tick(self):
        if self.cfg_error:  # ponytail: sticky until config.json fixed + restart, no 5s timer
            return self.set("error", f"Configuration error: {self.cfg_error}")
        if not self.cfg["token"]:
            return self.set("waiting", "Not paired")
        if self.cfg["paused"]:
            return self.set("waiting", "Paused")
        if self.sender is None:
            self.new_sender()
        s = self.sender
        if s.error:
            return self.set("error", "Token rejected - re-pair" if s.error == "re-pair" else "Redirect blocked - check api_base")
        if self.pid is None:
            return self.set("waiting", "Waiting for GMod")
        if self.log is None or not self.log.exists():
            return self.set("error", "console.log not found (set log_path in config.json)")
        if self.read["gmod_pid"] not in (None, self.pid):
            s.q.clear()  # new GMod run: old queued lines belong to the previous log
        lines, off = tailer.tail(self.log, self.read, self.pid)
        first = self.read["path"] is None
        self.read.update(path=str(self.log), offset=off, gmod_pid=self.pid)
        if first:
            self.commit(off)
        if lines:
            s.add(filtering.apply_rules(lines, self.st["rules"]), off)
        s.flush()
        if s.server_rules_version not in (None, self.st["last_rules_version"]):
            self.fetch_rules()
        if s.error:
            self.set("error", "Token rejected - re-pair" if s.error == "re-pair" else "Redirect blocked - check api_base")
        elif s.retry_at > time.time():
            self.set("error", "Backend unreachable, retrying")
        else:
            self.set("connected", "Connected")

    # --- menu ---
    def pair(self, *_):
        # Own thread: blocking pystray's menu callback with a Tk loop froze both the menu and the dialog.
        if self.cfg_error or getattr(self, "_pairing", False):
            return
        self._pairing = True

        def run():
            try:
                self._pair_dialog()
            finally:
                self._pairing = False

        threading.Thread(target=run, daemon=True).start()

    def _pair_dialog(self):
        from tkinter import Tk, Frame, Label, Button, Entry

        root = Tk()
        root.title("Phoenix Tray - Pair Token")
        root.attributes("-topmost", True)
        root.geometry("400x300")

        # Instructions frame
        instr_frame = Frame(root, padx=10, pady=10)
        instr_frame.pack(fill="both", expand=False)

        Label(instr_frame, text="How to get your pairing token:", font=("Arial", 10, "bold")).pack(anchor="w")

        steps_text = (
            "1. Open the Phoenix Order Member panel\n"
            "2. Go to Game Alerts page\n"
            "3. Find 'Tray app token' card\n"
            "4. Click 'Generate token'\n"
            "5. Copy the token\n"
            "6. Paste it below"
        )
        Label(instr_frame, text=steps_text, font=("Arial", 9), justify="left").pack(anchor="w", pady=(5, 10))

        # Open pairing page button
        def open_pairing():
            base_url = self.get_base_url()
            webbrowser.open(f"{base_url}/member/alerts")

        Button(instr_frame, text="Open pairing page →", command=open_pairing, bg="#ff6a00", fg="white").pack(anchor="w", pady=(0, 10))

        # Token input frame
        input_frame = Frame(root, padx=10, pady=5)
        input_frame.pack(fill="both", expand=True)

        Label(input_frame, text="Paste token here:", font=("Arial", 9)).pack(anchor="w", pady=(5, 2))
        token_entry = Entry(input_frame, width=50)
        token_entry.pack(anchor="w", pady=(0, 10))
        token_entry.focus()

        # Button frame
        btn_frame = Frame(root, padx=10, pady=10)
        btn_frame.pack(fill="x")

        token_value = [None]

        def submit():
            token_value[0] = token_entry.get().strip()
            root.destroy()

        def cancel():
            root.destroy()

        Button(btn_frame, text="OK", command=submit, bg="#ff6a00", fg="white").pack(side="left", padx=5)
        Button(btn_frame, text="Cancel", command=cancel).pack(side="left", padx=5)

        root.lift()
        root.focus_force()
        root.mainloop()

        token = token_value[0]
        if not token:
            return

        with self.lock:
            self.cfg.update(token=token)
            config.save_config(self.cfg)
            self.sender = None
            self.fetch_rules()
            if self.state != "error":
                self.set("connected", "Paired")

    def toggle_pause(self, *_):
        if self.cfg_error:
            return
        self.cfg["paused"] = not self.cfg["paused"]
        config.save_config(self.cfg)

    def refresh_rules(self, *_):
        with self.lock:
            self.fetch_rules()

    def open_folder(self, *_):
        target = self.log.parent if self.log else config.app_dir()
        subprocess.Popen(["explorer.exe", str(target)])

    def open_member_site(self, *_):
        """Open the member site in the default browser."""
        base_url = self.get_base_url()
        webbrowser.open(f"{base_url}/member")

    def open_staff_site(self, *_):
        """Open the staff site (command center) in the default browser."""
        base_url = self.get_base_url()
        webbrowser.open(f"{base_url}/command-center")

    def autostart_on(self):
        import winreg
        try:
            with winreg.OpenKey(winreg.HKEY_CURRENT_USER, RUN_KEY) as k:
                winreg.QueryValueEx(k, "PhoenixTray")
                return True
        except OSError:
            return False

    def toggle_autostart(self, *_):
        import winreg
        cmd = f'"{sys.executable}"' if getattr(sys, "frozen", False) else f'"{sys.executable}" -m phoenix_tray.main'
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, RUN_KEY, 0, winreg.KEY_SET_VALUE) as k:
            if self.autostart_on():
                winreg.DeleteValue(k, "PhoenixTray")
            else:
                winreg.SetValueEx(k, "PhoenixTray", 0, winreg.REG_SZ, cmd)

    def quit(self, *_):
        self.stop.set()
        self.icon.stop()

    def menu(self):
        I = pystray.MenuItem
        return pystray.Menu(
            I(lambda _: self.label, None, enabled=False),
            I("Pair...", self.pair),
            I(lambda _: "Resume" if self.cfg["paused"] else "Pause", self.toggle_pause),
            I("Refresh rules", self.refresh_rules),
            I("Open log folder", self.open_folder),
            I("Open Member site", self.open_member_site),
            I("Open Staff site", self.open_staff_site),
            I("Start with Windows", self.toggle_autostart, checked=lambda _: self.autostart_on()),
            I("Quit", self.quit),
        )

    def run(self):
        self.fetch_rules()  # cache fallback is already in self.st
        threading.Thread(target=self.loop, daemon=True).start()
        self.icon.run()


def worker():
    """The real app. Any crash is logged and exits non-zero so the supervisor relaunches us; Quit exits 0."""
    import traceback

    def log(*a):
        with open(config.app_dir() / "crash.log", "a", encoding="utf-8") as f:
            f.write(f"{time.ctime()}\n{''.join(traceback.format_exception(*a)) if len(a) == 3 else a}\n")

    threading.excepthook = lambda args: log(args.exc_type, args.exc_value, args.exc_traceback)
    try:
        App().run()
    except BaseException:
        log(*sys.exc_info())
        sys.exit(1)


def supervise(cmd, run=subprocess.run, sleep=time.sleep, now=time.time, max_delay=30):
    """Run the worker until it exits cleanly (Quit). Crashes restart it; quick repeat crashes back off so a bad
    config can't spin the CPU."""
    delay = 2
    while True:
        started = now()
        rc = run(cmd, creationflags=0x08000000, env={**os.environ, "PYINSTALLER_RESET_ENVIRONMENT": "1"}).returncode  # CREATE_NO_WINDOW
        if rc == 0:
            return
        delay = 2 if now() - started > 60 else min(delay * 2, max_delay)  # ran a while = fresh start, else back off
        sleep(delay)


if __name__ == "__main__":
    if "--worker" in sys.argv:
        worker()
    else:
        exe = [sys.executable] if getattr(sys, "frozen", False) else [sys.executable, "-m", "phoenix_tray.main"]
        supervise(exe + ["--worker"])

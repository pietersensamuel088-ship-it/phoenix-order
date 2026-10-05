import re
from pathlib import Path

import psutil

PROCS = {"gmod.exe", "hl2.exe"}
LOG_REL = Path("garrysmod") / "console.log"


def find_gmod():
    """Return (pid, exe_path) of a running GMod, else (None, None)."""
    for p in psutil.process_iter(["pid", "name", "exe"]):
        if (p.info["name"] or "").lower() in PROCS:
            return p.info["pid"], p.info["exe"]
    return None, None


def vdf_libraries(text: str) -> list[str]:
    return [m.replace("\\\\", "\\") for m in re.findall(r'"path"\s+"([^"]+)"', text)]


def steam_log_candidates() -> list[Path]:
    try:
        import winreg
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, r"Software\Valve\Steam") as k:
            steam = winreg.QueryValueEx(k, "SteamPath")[0]
    except (ImportError, OSError):
        return []
    libs = [steam]
    try:
        libs += vdf_libraries((Path(steam) / "steamapps" / "libraryfolders.vdf").read_text(encoding="utf-8", errors="replace"))
    except OSError:
        pass
    return [Path(lib) / "steamapps" / "common" / "GarrysMod" / LOG_REL for lib in libs]


def log_from_exe(exe: str | None) -> Path | None:
    if not exe:
        return None
    for d in [Path(exe).parent, *Path(exe).parents]:
        if (d / LOG_REL).exists():
            return d / LOG_REL
    return None


def detect(config: dict):
    """Return (pid, log_path) or (None, None). log_path None = GMod up but log not found."""
    pid, exe = find_gmod()
    if pid is None:
        return None, None
    if config.get("log_path"):
        return pid, Path(config["log_path"])
    p = log_from_exe(exe)
    if p:
        return pid, p
    for c in steam_log_candidates():
        if c.exists():
            return pid, c
    return pid, None

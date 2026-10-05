import os


def tail(path, state: dict, pid):
    """Read complete new lines. Returns (lines, new_offset). Caller persists state.

    First run (state.path None): start at EOF. Other path, shrunk file or new pid: start at 0.
    """
    size = os.path.getsize(path)
    offset = state.get("offset") or 0
    old_pid = state.get("gmod_pid")
    if state.get("path") is None:
        offset = size
    elif state["path"] != str(path) or size < offset or (old_pid is not None and pid != old_pid):
        offset = 0
    if size <= offset:
        return [], offset
    with open(path, "rb") as f:
        f.seek(offset)
        data = f.read(min(1024 * 1024, size - offset))  # ponytail: 1 MB per call, rest next poll
    end = data.rfind(b"\n")
    if end < 0:
        return [], offset + len(data) if len(data) == 1024 * 1024 else offset  # 1 MB without newline: skip it, don't stall
    chunk = data[: end + 1]
    return chunk.decode("utf-8", errors="replace").splitlines(), offset + len(chunk)

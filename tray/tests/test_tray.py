import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from phoenix_tray import config, detector, filtering, sender, tailer  # noqa: E402


def test_filtering():
    rules = {"contains": ["TURF WAR", " killed "]}
    assert filtering.apply_rules(["a TURF WAR b", "noise", "x killed y", "turf war"], rules) == ["a TURF WAR b", "x killed y"]
    assert filtering.apply_rules(["a"], None) == []


def test_tail_first_run_partial_and_rotation(tmp_path):
    log = tmp_path / "console.log"
    log.write_bytes(b"old\n")
    st = {"path": None, "offset": 0, "gmod_pid": None}
    lines, off = tailer.tail(log, st, 1)
    assert lines == [] and off == 4  # first run: EOF, no backlog
    st.update(path=str(log), offset=off, gmod_pid=1)
    log.write_bytes(b"old\nnew1\npart")
    lines, off = tailer.tail(log, st, 1)
    assert lines == ["new1"] and off == 9  # partial line held back
    st["offset"] = off
    log.write_bytes(b"old\nnew1\npartial\n\xff\n")
    lines, off = tailer.tail(log, st, 1)
    assert lines[0] == "partial" and "\ufffd" in lines[1]
    st["offset"] = off
    log.write_bytes(b"x\n")  # shrunk -> rotation
    assert tailer.tail(log, st, 1)[0] == ["x"]
    st["offset"] = 2
    assert tailer.tail(log, st, 2)[0] == ["x"]  # new pid -> from 0


def test_vdf_paths():
    vdf = r'''"libraryfolders" { "0" { "path"		"C:\\Program Files (x86)\\Steam" } "1" { "path" "D:\\Games\\SteamLibrary" } }'''
    assert detector.vdf_libraries(vdf) == [r"C:\Program Files (x86)\Steam", r"D:\Games\SteamLibrary"]


def _sender(statuses, committed):
    it = iter(statuses)
    t = [0.0]
    s = sender.Sender("http://x", "po_t", committed.append, post=lambda *a: (next(it), {}, {"rules_version": 2}), clock=lambda: t[0])
    return s, t


def test_offset_commit_only_on_2xx():
    committed = []
    s, t = _sender([503, 500, 200], committed)
    s.add(["a", "b"], 50)
    t[0] = 3
    assert not s.flush() and committed == [] and len(s.q) == 2
    assert not s.flush()  # still backing off
    t[0] = 10
    assert not s.flush() and committed == []
    t[0] = 30
    assert s.flush() and committed == [50] and not s.q


def test_sender_401_and_413():
    committed = []
    s, t = _sender([401], committed)
    s.add(["a"], 5)
    t[0] = 3
    s.flush()
    assert s.error == "re-pair" and committed == [] and not s.due()
    s, t = _sender([413], committed)
    s.add(["a"], 7)
    t[0] = 3
    assert s.flush() and committed == [7]


def test_config_roundtrip(tmp_path):
    assert config.load_config(tmp_path)["paused"] is False
    c = config.load_config(tmp_path)
    c["token"] = "po_x"
    config.save_config(c, tmp_path)
    assert config.load_config(tmp_path)["token"] == "po_x"
    config.save_state({"offset": 9}, tmp_path)
    assert config.load_state(tmp_path)["offset"] == 9


def test_long_line_truncated_and_bad_api_base(tmp_path):
    sent = []
    s = sender.Sender("https://x", "t", lambda o: None, post=lambda m, u, t, b: (sent.append(b) or (200, {}, None)), clock=lambda: 100.0)
    s.add(["a" * 1500], 5)
    s.last_flush = 0
    assert s.flush() and len(sent[0]["lines"][0]["text"]) == 1000
    (tmp_path / "config.json").write_text('{"api_base": "http://evil.example"}')
    import pytest
    with pytest.raises(ValueError):
        config.load_config(tmp_path)
    (tmp_path / "config.json").write_text('{"api_base": "http://localhost.evil.com"}')
    with pytest.raises(ValueError):
        config.load_config(tmp_path)


def test_supervisor_restarts_crashes_with_backoff_and_stops_on_clean_exit():
    from types import SimpleNamespace as R
    from phoenix_tray.main import supervise

    codes, sleeps, t = iter([1, 1, 1, 0]), [], [0.0]
    supervise(["x"], run=lambda *a, **k: R(returncode=next(codes)), sleep=sleeps.append, now=lambda: t[0])
    assert sleeps == [4, 8, 16]  # quick repeat crashes back off, clean exit (Quit) ends the loop

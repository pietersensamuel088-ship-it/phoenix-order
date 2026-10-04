from backend.app.channels import ANNOUNCEMENT_KEYS, CHANNEL_KEYS, CHANNEL_SETTINGS, MESSAGE_LIMIT, split_message


def test_channel_keys_are_unique_and_channel_ids():
    keys = [item["key"] for item in CHANNEL_SETTINGS]
    assert len(keys) == len(set(keys)) == len(CHANNEL_KEYS)
    assert all(key.endswith("_channel_id") for key in keys)
    assert ANNOUNCEMENT_KEYS == ["announcement_channel_id", "officer_announcement_channel_id"]


def test_short_text_is_one_message():
    assert split_message("hello\nworld") == ["hello\nworld"]


def test_text_at_the_limit_is_not_split():
    text = "a" * MESSAGE_LIMIT
    assert split_message(text) == [text]


def test_splits_on_line_breaks_and_keeps_every_line():
    lines = [f"line {i} " + "x" * 90 for i in range(60)]
    chunks = split_message("\n".join(lines))
    assert len(chunks) > 1
    assert all(len(chunk) <= MESSAGE_LIMIT for chunk in chunks)
    assert "\n".join(chunks).splitlines() == lines


def test_very_long_single_line_is_cut_hard():
    chunks = split_message("intro\n" + "y" * 4500 + "\noutro")
    assert all(len(chunk) <= MESSAGE_LIMIT for chunk in chunks)
    assert "".join(chunks).replace("\n", "") == "intro" + "y" * 4500 + "outro"


def test_custom_limit():
    assert split_message("aaa\nbbb\nccc", limit=7) == ["aaa\nbbb", "ccc"]


def test_empty_text_still_returns_one_chunk():
    assert split_message("") == [""]
    assert split_message("   ") == ["   "]

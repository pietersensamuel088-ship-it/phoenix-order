import pytest

from backend.app.permissions import granted_by_discord, rank_number, rank_position


def test_no_bits_grants_nothing():
    assert granted_by_discord([]) == set()
    assert granted_by_discord([0]) == set()


def test_administrator_and_manage_server_grant_admin():
    assert granted_by_discord([1 << 3]) == {"admin"}
    assert granted_by_discord([1 << 5]) == {"admin"}


def test_bits_are_combined_across_roles():
    granted = granted_by_discord([1 << 28, (1 << 2) | (1 << 7)])
    assert granted == {"members.read", "members.rank", "blacklist.manage", "audit.read"}


def test_timeout_and_kick_grant_loa():
    assert granted_by_discord([1 << 40]) == {"members.read", "loa.manage"}
    assert granted_by_discord([1 << 1]) == {"members.read", "loa.manage"}


def test_unrelated_bits_are_ignored():
    assert granted_by_discord([1 << 11]) == set()  # Send Messages


@pytest.mark.parametrize("name,expected", [
    ("Eternal Flame 『I", 1),
    ("Ember 『IV", 4),
    ("Spark 『IX", 9),
    ("Ash 『XIV", 14),
    ("Ash 『 XL ", 40),
    ("Old 『C", 100),
])
def test_rank_number_reads_roman_numerals(name, expected):
    assert rank_number(name) == expected


@pytest.mark.parametrize("name", ["Officer", "Phoenix I", "Rank 『", "Rank 『M", "Rank 『I extra"])
def test_rank_number_rejects_other_names(name):
    assert rank_number(name) is None


def test_rank_position_puts_i_highest():
    assert rank_position(1) > rank_position(2) > rank_position(10)
    assert rank_position(1) == 99

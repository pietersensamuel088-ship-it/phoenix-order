"""Suggested Command Center permissions from Discord, used when the bot creates a rank."""
import re

# Discord permission bit -> Command Center permissions it suggests.
DISCORD_GRANTS: dict[int, tuple[str, ...]] = {
    1 << 3: ("admin",),                                   # Administrator
    1 << 5: ("admin",),                                   # Manage Server
    1 << 28: ("members.read", "members.rank"),            # Manage Roles
    1 << 2: ("members.read", "blacklist.manage"),         # Ban Members
    1 << 1: ("members.read", "loa.manage"),               # Kick Members
    1 << 40: ("members.read", "loa.manage"),              # Timeout Members
    1 << 7: ("audit.read",),                              # View Audit Log
}

# Rank roles end with 『<roman numeral>, e.g. "Eternal Flame 『I" (I is the highest).
RANK_NAME = re.compile(r"『\s*([IVXLC]+)\s*$")
ROMAN = {"I": 1, "V": 5, "X": 10, "L": 50, "C": 100}


def granted_by_discord(permission_bits: list[int]) -> set[str]:
    granted: set[str] = set()
    for bits in permission_bits:
        for bit, permissions in DISCORD_GRANTS.items():
            if bits & bit:
                granted.update(permissions)
    return granted


def rank_number(role_name: str) -> int | None:
    match = RANK_NAME.search(role_name)
    if not match:
        return None
    total, previous = 0, 0
    for char in reversed(match.group(1)):
        value = ROMAN[char]
        total = total - value if value < previous else total + value
        previous = max(previous, value)
    return total or None


def rank_position(number: int) -> int:
    """Suggested position for a new rank: I is the highest."""
    return 100 - number

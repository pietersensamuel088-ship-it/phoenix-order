def apply_rules(lines, rules):
    """Keep lines containing any rule substring (case-sensitive)."""
    contains = (rules or {}).get("contains") or []
    return [t for t in lines if any(t.find(r) >= 0 for r in contains)]


def cached_rules(state: dict):
    return state.get("rules")

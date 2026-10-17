namespace PhoenixTray;

public static class Filtering
{
    /// <summary>Built-in rules, same as the server's CONSOLE_RULES (backend/app/game_alerts.py; a backend test keeps them in sync).
    /// Used whenever the tray has no rules yet, so it never sends everything and never sends nothing.</summary>
    public static readonly IReadOnlyList<string> DefaultContains = new[]
    {
        "was tripped by", "Your gang territory", "TURF WAR", "won the turf battle", " killed ", "PO_SIT_TAKEN",
        "[Printer]", "[DarkRP] +", "Successfully transferred", "[DarkRP] You gave", "[DarkRP] You have donated",
        "joined the event", "left the event", "Event joins are now", "Thanks for playing", " is on! Type",
        " has joined the game", " left the game", " was killed by ", " suicided!", " has been made a ",
        " changed their RPName to: ", " has been arrested by ", " has been released from jail!", "[Cuffs] ",
        "has started robbing the bank",
    };

    public static bool Matches(string line, Rules? rules)
    {
        var c = rules?.Contains is { Count: > 0 } own ? own : DefaultContains;
        return c.Any(r => line.Contains(r, StringComparison.Ordinal));
    }

    public static List<string> Apply(IEnumerable<string> lines, Rules? rules) => lines.Where(l => Matches(l, rules)).ToList();
}

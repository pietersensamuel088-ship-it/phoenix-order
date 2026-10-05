namespace PhoenixTray;

public static class Filtering
{
    public static List<string> Apply(IEnumerable<string> lines, Rules? rules)
    {
        var c = rules?.Contains;
        if (c == null || c.Count == 0) return lines.ToList();
        return lines.Where(l => c.Any(r => l.Contains(r, StringComparison.Ordinal))).ToList();
    }
}

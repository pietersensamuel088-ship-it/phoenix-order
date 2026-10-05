using System.Text.Json;

namespace PhoenixTray;

/// <summary>console.log has no timestamps. Every minute the tray notes (log size, wall clock time) in its own file, and a
/// re-read uses those notes to estimate when each old line was written (linear between two notes). Nothing is written into
/// console.log: GMod owns that file and an outside write would be overwritten or corrupt it.</summary>
public class TimeAnchors
{
    public const int Max = 3000; // about two days at one note a minute
    readonly List<(long offset, double t)> a = new();

    public int Count => a.Count;

    /// <summary>First note for a given size wins: if the file did not grow, the lines up to that size were written by then.</summary>
    public void Add(long offset, double t)
    {
        if (a.Count > 0 && offset < a[^1].offset) a.Clear(); // the file started over (new GMod run)
        if (a.Count > 0 && offset == a[^1].offset) return;
        a.Add((offset, t));
        if (a.Count > Max) a.RemoveAt(0);
    }

    public void Clear() => a.Clear();

    /// <summary>Estimated unix time of the line that ends at byte `offset`; `fallback` when there are no notes.</summary>
    public double Estimate(long offset, double fallback)
    {
        if (a.Count == 0) return fallback;
        var i = a.FindLastIndex(x => x.offset <= offset);
        if (i < 0) return a[0].t;
        if (i == a.Count - 1) return a[i].t;
        var (o1, t1) = a[i]; var (o2, t2) = a[i + 1];
        return o2 == o1 ? t1 : t1 + (offset - o1) / (double)(o2 - o1) * (t2 - t1);
    }

    public string ToJson(string run) => JsonSerializer.Serialize(new Saved { Run = run, Notes = a.Select(x => new[] { (double)x.offset, x.t }).ToList() });

    /// <summary>Loads notes saved for the same GMod run; anything else (other run, bad file) gives an empty set.</summary>
    public static TimeAnchors FromJson(string? json, string run)
    {
        var r = new TimeAnchors();
        try
        {
            var s = json == null ? null : JsonSerializer.Deserialize<Saved>(json);
            if (s?.Run == run && s.Notes != null)
                foreach (var n in s.Notes) if (n.Length == 2) r.Add((long)n[0], n[1]);
        }
        catch (JsonException) { }
        return r;
    }

    class Saved { public string? Run { get; set; } public List<double[]>? Notes { get; set; } }
}

using System.Text.Json.Nodes;

namespace PhoenixTray;

/// <summary>Events shown in the Voice window. Thread-safe; capped at Max, oldest dropped.</summary>
public class VoiceFeed
{
    public const int Max = 200;
    public static readonly string[] Categories = { "Combat", "Rounds", "Withdrawals", "Payments", "Territory", "Scanners", "Sits", "Events", "Pairing", "Other" };

    readonly object gate = new();
    readonly List<(string cat, string text)> items = new();

    public event Action? Changed;

    public void Add(string category, string text) => AddMany(new[] { (category, text) });

    static string Category(string kind) => kind switch
    {
        "kill" or "raid" => "Combat",
        "round" => "Rounds",
        "withdrawal" => "Withdrawals",
        "payment" => "Payments",
        "territory" or "turfwar" or "turf_won" => "Territory",
        "scanner" => "Scanners",
        "sit" => "Sits",
        "event_start" or "event_join" or "event_locked" or "event_leave" or "event_end" => "Events",
        _ => "Other",
    };

    /// <summary>Server `events`: keeps saved and dup; history, old, ignored (except payments, with the reason) are skipped.</summary>
    public void AddServer(JsonArray events)
    {
        var add = new List<(string, string)>();
        foreach (var e in events)
        {
            if (e is not JsonObject o) continue;
            var kind = o["kind"]?.ToString() ?? "";
            var status = o["status"]?.ToString();
            var text = o["text"]?.ToString() ?? "";
            if (status == "dup") text += " · already reported";
            else if (status == "ignored" && kind == "payment")
            {
                var reason = (o["reason"] ?? o["info"]?["reason"])?.ToString();
                if (!string.IsNullOrEmpty(reason)) text = $"{text} · {reason}";
            }
            else if (status != "saved") continue;
            add.Add((Category(kind), text));
        }
        AddMany(add);
    }

    void AddMany(IReadOnlyCollection<(string cat, string text)> add)
    {
        if (add.Count == 0) return;
        lock (gate)
        {
            items.AddRange(add);
            if (items.Count > Max) items.RemoveRange(0, items.Count - Max);
        }
        Changed?.Invoke();
    }

    /// <summary>Newest first, "Category — text".</summary>
    public List<string> GetSnapshot(string? category = null)
    {
        lock (gate)
            return items.Where(i => category == null || i.cat == category).Select(i => $"{i.cat} — {i.text}").Reverse().ToList();
    }
}

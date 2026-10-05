using System.Text.Json.Nodes;
using Xunit;

namespace PhoenixTray.Tests;

public class VoiceFeedTests
{
    static JsonArray Ev(string kind, string status, string text = "t", string? reason = null)
    {
        var o = new JsonObject { ["kind"] = kind, ["status"] = status, ["text"] = text, ["info"] = new JsonObject() };
        if (reason != null) ((JsonObject)o["info"]!)["reason"] = reason;
        return new JsonArray(o);
    }

    [Fact]
    public void Caps_at_200_dropping_oldest_and_lists_newest_first()
    {
        var f = new VoiceFeed();
        for (var i = 0; i < 250; i++) f.Add("Other", "e" + i);
        var s = f.GetSnapshot();
        Assert.Equal(200, s.Count);
        Assert.Equal("Other — e249", s[0]);
        Assert.Equal("Other — e50", s[^1]);
    }

    [Theory]
    [InlineData("kill", "Combat"), InlineData("raid", "Combat"), InlineData("round", "Rounds"), InlineData("withdrawal", "Withdrawals"),
     InlineData("payment", "Payments"), InlineData("territory", "Territory"), InlineData("turfwar", "Territory"), InlineData("turf_won", "Territory"),
     InlineData("scanner", "Scanners"), InlineData("sit", "Sits"), InlineData("zzz", "Other"),
     InlineData("event_start", "Events"), InlineData("event_join", "Events"), InlineData("event_locked", "Events"),
     InlineData("event_leave", "Events"), InlineData("event_end", "Events")]
    public void Maps_kind_to_category(string kind, string cat)
    {
        var f = new VoiceFeed();
        f.AddServer(Ev(kind, "saved", "x"));
        Assert.Equal($"{cat} — x", Assert.Single(f.GetSnapshot()));
    }

    [Fact]
    public void Skips_history_old_and_ignored_non_payments()
    {
        var f = new VoiceFeed();
        f.AddServer(Ev("kill", "history"));
        f.AddServer(Ev("kill", "old"));
        f.AddServer(Ev("kill", "ignored"));
        f.AddServer(Ev("kill", "tray"));
        Assert.Empty(f.GetSnapshot());
    }

    [Fact]
    public void Keeps_ignored_payment_with_reason()
    {
        var f = new VoiceFeed();
        f.AddServer(Ev("payment", "ignored", "Payment $5", "Payment ignored: expected $10"));
        Assert.Equal("Payments — Payment $5 · Payment ignored: expected $10", Assert.Single(f.GetSnapshot()));
    }

    [Fact]
    public void Dup_is_kept_and_marked()
    {
        var f = new VoiceFeed();
        f.AddServer(Ev("kill", "dup", "A killed B"));
        Assert.Equal("Combat — A killed B · already reported", Assert.Single(f.GetSnapshot()));
    }

    [Fact]
    public void Changed_fires_and_category_filter_works()
    {
        var f = new VoiceFeed();
        var n = 0;
        f.Changed += () => n++;
        f.Add("Pairing", "Paired");
        f.Add("Other", "x");
        Assert.Equal(2, n);
        Assert.Equal("Pairing — Paired", Assert.Single(f.GetSnapshot("Pairing")));
    }
}

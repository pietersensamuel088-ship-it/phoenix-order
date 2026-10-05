using Xunit;

namespace PhoenixTray.Tests;

public class TimeAnchorsTests
{
    [Fact]
    public void Estimates_between_notes_linearly_and_uses_the_nearest_note_outside()
    {
        var a = new TimeAnchors();
        a.Add(0, 1000); a.Add(1000, 1060); a.Add(3000, 1120);
        Assert.Equal(1030, a.Estimate(500, 0), 3);     // halfway through the first minute
        Assert.Equal(1090, a.Estimate(2000, 0), 3);    // halfway through the second
        Assert.Equal(1120, a.Estimate(9999, 0), 3);    // after the last note: the latest we know
        Assert.Equal(1000, a.Estimate(0, 0), 3);
    }

    [Fact]
    public void No_notes_gives_the_fallback_and_a_line_before_the_first_note_gets_the_first_time()
    {
        Assert.Equal(777, new TimeAnchors().Estimate(10, 777));
        var a = new TimeAnchors(); a.Add(500, 2000);
        Assert.Equal(2000, a.Estimate(100, 0));
    }

    [Fact]
    public void Idle_log_keeps_the_first_time_for_a_size_and_a_restart_clears_the_notes()
    {
        var a = new TimeAnchors();
        a.Add(100, 10); a.Add(100, 70); // file did not grow: lines up to 100 were there at t=10
        Assert.Equal(1, a.Count);
        Assert.Equal(10, a.Estimate(100, 0));
        a.Add(50, 200); // smaller size: the file started over
        Assert.Equal(1, a.Count);
        Assert.Equal(200, a.Estimate(50, 0));
    }

    [Fact]
    public void Save_and_load_roundtrip_only_for_the_same_run()
    {
        var a = new TimeAnchors(); a.Add(0, 5); a.Add(100, 65);
        var json = a.ToJson("12:99");
        Assert.Equal(2, TimeAnchors.FromJson(json, "12:99").Count);
        Assert.Equal(0, TimeAnchors.FromJson(json, "13:100").Count); // another GMod run
        Assert.Equal(0, TimeAnchors.FromJson("not json", "12:99").Count);
        Assert.Equal(0, TimeAnchors.FromJson(null, "12:99").Count);
    }

    [Fact]
    public void Tail_reports_where_each_line_ends()
    {
        var f = Path.GetTempFileName();
        File.WriteAllText(f, "aaa\nbb\nccc\n");
        var st = new ReadState { Path = f, Offset = 0 };
        var (lines, off, ends) = Tailer.TailWithEnds(f, st, null);
        Assert.Equal(new[] { "aaa", "bb", "ccc" }, lines);
        Assert.Equal(new long[] { 4, 7, 11 }, ends);
        Assert.Equal(11, off);
    }

    [Fact]
    public void History_times_are_used_but_always_kept_older_than_the_servers_live_window()
    {
        var sent = new List<long>();
        var s = new Sender("http://localhost:1", "t", _ => { }, null,
            (m, u, t, b) => { foreach (var l in b!["lines"]!.AsArray()) sent.Add(l!["at"]!.GetValue<long>()); return (200, null, null); }, () => 10_000);
        s.Add(new[] { "x", "y" }, 11, history: true, times: new long[] { 5_000, 9_999 }); // the second is too recent: clamped
        s.Flush(20_000);
        Assert.Equal(new long[] { 5_000, 10_000 - Sender.HistoryAge }, sent);
    }
}

using System.Text.Json.Nodes;
using Xunit;

namespace PhoenixTray.Tests;

public class SenderTests
{
    static (Sender s, double[] t, List<long> committed, List<JsonNode?> sent) Make(params int[] statuses)
    {
        var i = 0;
        var t = new[] { 0.0 };
        var committed = new List<long>();
        var sent = new List<JsonNode?>();
        var s = new Sender("http://x", "po_t", committed.Add,
            post: (m, u, tok, b) => { sent.Add(b); var st = statuses[Math.Min(i++, statuses.Length - 1)]; return (st, null, new JsonObject { ["rules_version"] = "v2" }); },
            clock: () => t[0]);
        return (s, t, committed, sent);
    }

    static List<string> Lines(int n) => Enumerable.Range(0, n).Select(i => "l" + i).ToList();

    [Fact]
    public void Batch_trigger_at_200_lines()
    {
        var (s, t, c, sent) = Make(200);
        s.Add(Lines(199), 1);
        Assert.False(s.Due());
        s.Add(Lines(1), 2);
        Assert.True(s.Due());
        Assert.True(s.Flush().done);
        Assert.Equal(200, ((JsonArray)sent[0]!["lines"]!).Count);
        Assert.Equal(new long[] { 2 }, c);
    }

    [Fact]
    public void Time_trigger_after_2s()
    {
        var (s, t, _, _) = Make(200);
        s.Add(Lines(1), 1);
        t[0] = 1.9;
        Assert.False(s.Due());
        t[0] = 2.0;
        Assert.True(s.Due());
    }

    [Fact]
    public void Backoff_doubles_to_60()
    {
        var (s, t, c, _) = Make(503);
        s.Add(Lines(1), 9);
        var waits = new List<double>();
        for (var k = 0; k < 7; k++)
        {
            t[0] += 100; // always past retry_at
            Assert.False(s.Flush().done);
            waits.Add(s.Backoff);
        }
        Assert.Equal(new double[] { 4, 8, 16, 32, 60, 60, 60 }, waits);
        Assert.Empty(c);
        Assert.Equal(1, s.Count);
    }

    [Fact]
    public void Backoff_blocks_until_elapsed()
    {
        var (s, t, _, _) = Make(503);
        s.Add(Lines(1), 1);
        t[0] = 3; s.Flush();            // wait 2 -> retry_at 5
        Assert.False(s.Due(4.9));
        Assert.True(s.Due(5));
        t[0] = 10; s.Flush();           // second failure: wait 4 -> 14
        Assert.False(s.Due(13.9));
        Assert.True(s.Due(14));
    }

    [Fact]
    public void Retry_after_longer_than_backoff_wins()
    {
        var t = new[] { 3.0 };
        var s = new Sender("http://x", "t", _ => { }, post: (m, u, k, b) => (429, TimeSpan.FromSeconds(30), null), clock: () => t[0]);
        s.Add(Lines(1), 1);
        t[0] = 5;
        s.Flush();
        Assert.False(s.Due(34.9));
        Assert.True(s.Due(35));
    }

    [Fact]
    public void Status_401_sets_repair_and_stops()
    {
        var (s, t, c, _) = Make(401);
        s.Add(Lines(1), 5);
        t[0] = 3;
        var r = s.Flush();
        Assert.Equal((false, "re-pair"), (r.done, r.error));
        Assert.Equal("re-pair", s.Error);
        Assert.Empty(c);
        Assert.False(s.Due());
    }

    [Fact]
    public void Status_3xx_sets_bad_api_base()
    {
        var (s, t, c, _) = Make(302);
        s.Add(Lines(1), 5);
        t[0] = 3;
        Assert.Equal("bad api_base", s.Flush().error);
        Assert.Empty(c);
        Assert.False(s.Due());
    }

    [Theory]
    [InlineData(413)]
    [InlineData(422)]
    public void Status_413_422_drops_batch_silently(int status)
    {
        var (s, t, c, _) = Make(status);
        s.Add(Lines(1), 7);
        t[0] = 3;
        var r = s.Flush();
        Assert.True(r.done);
        Assert.Null(r.error);
        Assert.Equal(new long[] { 7 }, c);
        Assert.Equal(0, s.Count);
    }

    [Fact]
    public void Queue_caps_at_5000_dropping_oldest()
    {
        var (s, t, _, sent) = Make(200);
        for (var i = 0; i < 5001; i++) s.Add(new[] { "n" + i }, i);
        Assert.Equal(5000, s.Count);
        t[0] = 3;
        s.Flush();
        Assert.Equal("n1", (string)sent[0]!["lines"]![0]!["text"]!);
    }

    [Fact]
    public void Commit_never_passes_unsent_lines()
    {
        var (s, t, c, _) = Make(200);
        s.Add(Lines(250), 99); // only last line carries offset 99
        t[0] = 3;
        Assert.True(s.Flush().done);
        Assert.Empty(c);        // first 200 carry no offset
        Assert.Equal(50, s.Count);
        t[0] = 6;
        Assert.True(s.Flush().done);
        Assert.Equal(new long[] { 99 }, c);
    }

    [Fact]
    public void Filtered_chunk_commits_offset_without_post()
    {
        var (s, t, c, sent) = Make(200);
        s.Add(42);
        t[0] = 3;
        Assert.True(s.Flush().done);
        Assert.Empty(sent);
        Assert.Equal(new long[] { 42 }, c);
    }

    [Fact]
    public void Server_rules_version_change_is_reported_and_backoff_resets()
    {
        var (s, t, _, _) = Make(500, 200);
        s.Add(Lines(1), 1);
        t[0] = 3; s.Flush();
        Assert.Null(s.ServerRulesVersion);
        t[0] = 100;
        var r = s.Flush();
        Assert.Equal("v2", r.rulesVersion);
        Assert.Equal("v2", s.ServerRulesVersion);
        Assert.NotEqual(s.RulesVersion, s.ServerRulesVersion); // caller refetches rules
        Assert.Equal(2.0, s.Backoff);
    }

    [Theory]
    [InlineData(200, true, 1)]   // 2xx with events
    [InlineData(200, false, 0)]  // 2xx, old server without events
    [InlineData(503, true, 0)]   // failure
    public void OnEvents_fires_only_on_2xx_with_events(int status, bool withEvents, int calls)
    {
        var got = new List<JsonArray>();
        var t = new[] { 0.0 };
        var s = new Sender("http://x", "t", _ => { }, clock: () => t[0], onEvents: got.Add, post: (m, u, k, b) =>
        {
            var body = new JsonObject { ["rules_version"] = 2 };
            if (withEvents) body["events"] = new JsonArray(new JsonObject { ["kind"] = "kill", ["text"] = "x" });
            return (status, null, body);
        });
        s.Add(Lines(1), 1);
        t[0] = 3; s.Flush();
        Assert.Equal(calls, got.Count);
        if (calls == 1) Assert.Equal("kill", (string)got[0][0]!["kind"]!);
    }

    [Fact]
    public void Text_truncated_to_1000_without_splitting_surrogate()
    {
        var (s, t, _, sent) = Make(200);
        s.Add(new[] { new string('a', 1500), new string('a', 999) + "\U0001F525" }, 5);
        t[0] = 3;
        s.Flush();
        var l = (JsonArray)sent[0]!["lines"]!;
        Assert.Equal(1000, ((string)l[0]!["text"]!).Length);
        Assert.Equal(999, ((string)l[1]!["text"]!).Length);
    }
}

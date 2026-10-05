using System.Net;
using System.Text.Json.Nodes;
using Xunit;

namespace PhoenixTray.Tests;

// Pure logic: no file I/O, no network (HttpMessageHandler mock), no WinForms.
public class LogRereaderTests
{
    class Mock(string json) : HttpMessageHandler
    {
        public string? Body;
        protected override HttpResponseMessage Send(HttpRequestMessage r, CancellationToken ct)
        {
            Body = r.Content?.ReadAsStringAsync().Result;
            return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(json) };
        }
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage r, CancellationToken ct) => Task.FromResult(Send(r, ct));
    }

    // Mirrors Tick/Step: one iteration of the re-read state machine against a fake file of `size` bytes.
    static (long offset, bool caught) Step(LogRereader rr, long offset, long size)
    {
        if (rr.TakeReset()) offset = 0;
        if (!rr.Active) return (offset, false);
        var next = Math.Min(size, offset + 1024 * 1024);
        if (next == offset) { rr.Caught(); return (offset, true); }
        return (next, false);
    }

    [Fact]
    public void Heartbeat_ParsesReReadFlag_ResetsOffset()
    {
        var m = new Mock("""{"ok":true,"re_read":true}""");
        var (ok, reRead) = Heartbeat.SendRe(new HttpClient(m), "https://x", "t", "1", "connected", true);
        Assert.True(ok); Assert.True(reRead);
        var rr = new LogRereader();
        rr.OnHeartbeat(ok, false, reRead);
        Assert.True(rr.Active);
        Assert.Equal(9000, Step(rr, 5000, 9000).offset); // reset to 0, one chunk covers the 9000-byte file
        Assert.True(rr.Active);
    }

    [Fact]
    public void Heartbeat_reset_goes_to_offset_zero()
    {
        var rr = new LogRereader();
        rr.OnHeartbeat(true, false, true);
        Assert.True(rr.TakeReset());
    }

    [Fact]
    public void ParseReRead_false_missing_or_garbage()
    {
        Assert.False(Heartbeat.ParseReRead("""{"ok":true,"re_read":false}"""));
        Assert.False(Heartbeat.ParseReRead("""{"ok":true}"""));
        Assert.False(Heartbeat.ParseReRead("not json"));
        Assert.False(Heartbeat.ParseReRead(null));
    }

    [Fact]
    public void Heartbeat_body_has_no_re_read_done_unless_set()
    {
        var m = new Mock("{}");
        Heartbeat.SendRe(new HttpClient(m), "https://x", "t", "1", "waiting", false);
        Assert.Equal(3, JsonNode.Parse(m.Body!)!.AsObject().Count);
        Heartbeat.SendRe(new HttpClient(m), "https://x", "t", "1", "waiting", false, true);
        Assert.True((bool)JsonNode.Parse(m.Body!)!["re_read_done"]!);
    }

    [Fact]
    public void ReRead_sends_done_after_file_consumed_then_stops()
    {
        var rr = new LogRereader();
        rr.OnHeartbeat(true, false, true);
        long off = 3_000_000; // already past 2 MB chunk boundary
        bool caught = false;
        for (var i = 0; i < 10 && !caught; i++)
        {
            (off, caught) = Step(rr, off, 2_500_000);
            if (i == 0) Assert.Equal(1024 * 1024, off); // reset to 0 then one 1 MB chunk
        }
        Assert.True(caught);
        Assert.True(rr.DoneToSend);
        rr.OnHeartbeat(true, true, false); // beat carried re_read_done, server cleared flag
        Assert.False(rr.Active);
        Assert.False(rr.DoneToSend);
    }

    [Fact]
    public void Repeated_re_read_true_is_idempotent()
    {
        var rr = new LogRereader();
        rr.OnHeartbeat(true, false, true);
        var (off, _) = Step(rr, 777, 5_000_000);
        Assert.Equal(1024 * 1024, off);
        rr.OnHeartbeat(true, false, true); // server still says true: must NOT reset again
        rr.OnHeartbeat(true, false, true);
        (off, _) = Step(rr, off, 5_000_000);
        Assert.Equal(2 * 1024 * 1024, off);
    }

    [Fact]
    public void Done_not_acked_is_retried_and_failed_beat_changes_nothing()
    {
        var rr = new LogRereader();
        rr.OnHeartbeat(true, false, true);
        Step(rr, 0, 0); Step(rr, 0, 0);
        Assert.True(rr.DoneToSend);
        rr.OnHeartbeat(false, true, false); // network failure
        Assert.True(rr.Active); Assert.True(rr.DoneToSend);
    }

    [Fact]
    public void Server_still_true_after_done_restarts_from_zero()
    {
        var rr = new LogRereader();
        rr.OnHeartbeat(true, false, true);
        Step(rr, 0, 0); Step(rr, 0, 0);
        rr.OnHeartbeat(true, true, true); // flag re-requested meanwhile
        Assert.True(rr.Active); Assert.False(rr.DoneToSend);
        Assert.Equal(0, Step(rr, 123, 0).offset);
    }

    [Fact]
    public void Manual_trigger_sets_offset_to_zero()
    {
        var rr = new LogRereader();
        Assert.False(rr.Active);
        rr.Start(); // menu click
        Assert.True(rr.Active);
        Assert.True(rr.TakeReset());
        Assert.False(rr.TakeReset()); // once per Start
        var rr2 = new LogRereader(); rr2.Start();
        Assert.Equal(1024, Step(rr2, 9999, 1024).offset);
    }

    [Fact]
    public void Idle_rereader_never_resets()
    {
        var rr = new LogRereader();
        rr.OnHeartbeat(true, false, false);
        Assert.False(rr.TakeReset());
        Assert.Equal(42, Step(rr, 42, 100).offset);
    }

    [Fact]
    public void Sender_stamps_history_lines_older_than_live_window()
    {
        var bodies = new List<JsonNode?>();
        var s = new Sender("https://x", "t", _ => { }, null, (m, u, t, b) => { bodies.Add(b); return (200, null, null); }, () => 1000);
        s.Add(["a"], 1, history: true);
        s.Add(["b"], 2);
        s.Flush(1010);
        var arr = bodies[0]!["lines"]!.AsArray();
        Assert.Equal(1000 - Sender.HistoryAge, (long)arr[0]!["at"]!);
        Assert.Equal(1000, (long)arr[1]!["at"]!);
        Assert.True((long)bodies[0]!["sent_at"]! - (long)arr[0]!["at"]! > 60);
    }
}

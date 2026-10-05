using System.Net;
using System.Text.Json.Nodes;
using Xunit;

namespace PhoenixTray.Tests;

public class HeartbeatTests
{
    class Mock(Func<HttpRequestMessage, HttpResponseMessage> f) : HttpMessageHandler
    {
        public HttpRequestMessage? Req; public string? Body;
        protected override HttpResponseMessage Send(HttpRequestMessage r, CancellationToken ct)
        { Req = r; Body = r.Content?.ReadAsStringAsync().Result; return f(r); }
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage r, CancellationToken ct) => Task.FromResult(Send(r, ct));
    }

    static (HttpClient, Mock) Client(HttpStatusCode code) => Client(_ => new HttpResponseMessage(code));
    static (HttpClient, Mock) Client(Func<HttpRequestMessage, HttpResponseMessage> f) { var m = new Mock(f); return (new HttpClient(m), m); }
    static readonly DateTime T = new(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc);

    [Fact]
    public void Send_posts_snake_case_body_with_bearer()
    {
        var (h, m) = Client(HttpStatusCode.OK);
        Assert.True(Heartbeat.Send(h, "https://x/", "po_t", "1.2.3", "connected", true, T));
        Assert.Equal("https://x/api/member/console-heartbeat", m.Req!.RequestUri!.ToString());
        Assert.Equal("Bearer po_t", m.Req.Headers.Authorization!.ToString());
        var b = JsonNode.Parse(m.Body!)!;
        Assert.Equal("1.2.3", (string)b["app_version"]!);
        Assert.Equal("connected", (string)b["state"]!);
        Assert.True((bool)b["gmod_running"]!);
        Assert.Equal(3, b.AsObject().Count);
    }

    [Theory]
    [InlineData(HttpStatusCode.Unauthorized)]
    [InlineData(HttpStatusCode.InternalServerError)]
    [InlineData(HttpStatusCode.TooManyRequests)]
    public void Send_false_on_error_status(HttpStatusCode c)
    {
        var (h, _) = Client(c);
        Assert.False(Heartbeat.Send(h, "https://x", "t", "1", "waiting", false, T));
    }

    [Fact]
    public void Send_false_on_network_error_and_timeout()
    {
        var (h, _) = Client(_ => throw new HttpRequestException("down"));
        Assert.False(Heartbeat.Send(h, "https://x", "t", "1", "waiting", false));
        var (h2, _) = Client(_ => throw new TaskCanceledException());
        Assert.False(Heartbeat.Send(h2, "https://x", "t", "1", "waiting", false));
    }

    [Theory]
    [InlineData(HttpStatusCode.OK, true, "Test OK — website received it")]
    [InlineData(HttpStatusCode.Unauthorized, false, "Token expired. Pair again.")]
    [InlineData(HttpStatusCode.BadGateway, false, "Server error. Try again later.")]
    [InlineData(HttpStatusCode.UnprocessableEntity, false, "Invalid request (this is a bug; contact support).")]
    [InlineData(HttpStatusCode.Redirect, false, "Invalid request (this is a bug; contact support).")]
    public void SendTest_messages(HttpStatusCode c, bool ok, string msg)
    {
        var (h, m) = Client(c);
        Assert.Equal((ok, msg), Heartbeat.SendTest(h, "https://x", "po_t", T));
        Assert.Equal("https://x/api/member/console-test", m.Req!.RequestUri!.ToString());
        Assert.Equal("Bearer po_t", m.Req.Headers.Authorization!.ToString());
    }

    [Fact]
    public void SendTest_network_error()
    {
        var (h, _) = Client(_ => throw new HttpRequestException());
        Assert.Equal((false, "Network error. Check your connection."), Heartbeat.SendTest(h, "https://x", "t"));
    }
}

using System.Net.Http.Headers;
using System.Text;
using System.Text.Json.Nodes;

namespace PhoenixTray;

public static class Heartbeat
{
    public const int TimeoutSecs = 15;

    // Returns HTTP status, 0 = network/timeout failure. Token only goes in the Authorization header.
    static int Post(HttpClient http, string url, string token, string path, JsonNode body) => Post(http, url, token, path, body, out _);

    static int Post(HttpClient http, string url, string token, string path, JsonNode body, out string? resBody)
    {
        resBody = null;
        try
        {
            using var req = new HttpRequestMessage(HttpMethod.Post, url.TrimEnd('/') + path);
            req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
            req.Content = new StringContent(body.ToJsonString(), Encoding.UTF8, "application/json");
            using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(TimeoutSecs));
            using var res = http.Send(req, cts.Token);
            if (res.IsSuccessStatusCode) resBody = res.Content.ReadAsStringAsync(cts.Token).GetAwaiter().GetResult();
            return (int)res.StatusCode;
        }
        catch (Exception e) when (e is HttpRequestException or IOException or OperationCanceledException or InvalidOperationException)
        {
            return 0;
        }
    }

    // `now` is accepted for API symmetry; bodies carry no timestamp (backend forbids extra fields).
    public static bool Send(HttpClient http, string url, string token, string appVersion, string state, bool gmodRunning, DateTime? now = null) =>
        SendRe(http, url, token, appVersion, state, gmodRunning).ok;

    /// <summary>Heartbeat + server's `re_read` answer. re_read_done is only put in the body when true.</summary>
    public static (bool ok, bool reRead) SendRe(HttpClient http, string url, string token, string appVersion, string state, bool gmodRunning, bool reReadDone = false)
    {
        var body = new JsonObject { ["app_version"] = appVersion, ["state"] = state, ["gmod_running"] = gmodRunning };
        if (reReadDone) body["re_read_done"] = true;
        var s = Post(http, url, token, "/api/member/console-heartbeat", body, out var res);
        return (s is >= 200 and < 300, s is >= 200 and < 300 && ParseReRead(res));
    }

    public static bool ParseReRead(string? json)
    {
        try { return json != null && JsonNode.Parse(json)?["re_read"] is JsonValue v && v.TryGetValue<bool>(out var b) && b; }
        catch (System.Text.Json.JsonException) { return false; }
    }

    public static (bool success, string message) SendTest(HttpClient http, string url, string token, DateTime? now = null) =>
        Post(http, url, token, "/api/member/console-test", new JsonObject()) switch
        {
            >= 200 and < 300 => (true, "Test OK — website received it"),
            401 => (false, "Token expired. Pair again."),
            >= 500 => (false, "Server error. Try again later."),
            0 => (false, "Network error. Check your connection."),
            _ => (false, "Invalid request (this is a bug; contact support)."),
        };
}

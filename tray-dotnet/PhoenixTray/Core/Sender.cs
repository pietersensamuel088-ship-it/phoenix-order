using System.Net.Http.Headers;
using System.Reflection;
using System.Text.Json.Nodes;

namespace PhoenixTray;

public record Line(long At, string Text);

public static class Http
{
    static readonly HttpClient Client = Make();

    static HttpClient Make()
    {
        // never follow redirects: the Bearer token must not leave the origin
        var c = new HttpClient(new HttpClientHandler { AllowAutoRedirect = false }) { Timeout = TimeSpan.FromSeconds(15) };
        var v = Assembly.GetExecutingAssembly().GetName().Version;
        c.DefaultRequestHeaders.UserAgent.ParseAdd("PhoenixTray/" + (v == null ? "1.0.0" : $"{v.Major}.{v.Minor}.{v.Build}"));
        return c;
    }

    /// <summary>Status 0 = network/parse failure. Token is only ever put in the Authorization header.</summary>
    public static (int status, TimeSpan? retryAfter, JsonNode? body) Send(string method, string url, string token, JsonNode? body = null)
    {
        try
        {
            using var req = new HttpRequestMessage(new HttpMethod(method), url);
            req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
            if (body != null) req.Content = new StringContent(body.ToJsonString(), System.Text.Encoding.UTF8, "application/json");
            using var res = Client.Send(req);
            var status = (int)res.StatusCode;
            var ra = res.Headers.RetryAfter?.Delta;
            if (status >= 400) return (status, ra, null);
            using var s = res.Content.ReadAsStream();
            using var ms = new MemoryStream();
            s.CopyTo(ms);
            return (status, ra, ms.Length == 0 ? null : JsonNode.Parse(ms.ToArray()));
        }
        catch (Exception e) when (e is HttpRequestException or IOException or TaskCanceledException or System.Text.Json.JsonException or InvalidOperationException)
        {
            return (0, null, null);
        }
    }
}

/// <summary>
/// Queue of (entry|null, endOffset|null). Only the last item of a tailed chunk carries endOffset, so a batch
/// that splits a chunk never commits past unsent lines. entry null = filtered-out chunk, offset only.
/// </summary>
public class Sender
{
    public const double FlushSecs = 2, BackoffMin = 2, BackoffMax = 60;
    public const int HistoryAge = 61; // server CONSOLE_LIVE_AGE is 60
    public const int FlushLines = 200, MaxQueue = 5000, MaxText = 1000;

    public delegate (int status, TimeSpan? retryAfter, JsonNode? body) Post(string method, string url, string token, JsonNode? body);

    readonly string url, token;
    readonly Action<long> commit;
    readonly Post post;
    readonly Func<double> clock;
    readonly Action<JsonArray>? onEvents;
    readonly LinkedList<(Line? entry, long? end)> q = new(); // ponytail: oldest dropped past 5000

    double lastFlush, retryAt, backoff = BackoffMin;

    public int? RulesVersion { get; }
    public string? Error { get; private set; }
    public int? ServerRulesVersion { get; private set; }
    public int Count => q.Count;
    public double Backoff => backoff;

    public Sender(string apiBase, string token, Action<long> commit, int? rulesVersion = null, Post? post = null, Func<double>? clock = null, Action<JsonArray>? onEvents = null)
    {
        this.onEvents = onEvents;
        url = apiBase.TrimEnd('/') + "/api/member/console-ingest";
        this.token = token; this.commit = commit; RulesVersion = rulesVersion;
        this.post = post ?? Http.Send;
        this.clock = clock ?? (() => DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() / 1000.0);
        lastFlush = this.clock();
    }

    void Push((Line?, long?) item)
    {
        if (q.Count >= MaxQueue) q.RemoveFirst();
        q.AddLast(item);
    }

    public void Add(long endOffset) => Push((null, endOffset));

    /// <summary>history (re-read): stamped older than the server's live window so it is stored, never posted to Discord.</summary>
    public void Add(IReadOnlyList<string> lines, long endOffset, bool history = false)
    {
        if (lines.Count == 0) { Add(endOffset); return; }
        var now = (long)clock() - (history ? HistoryAge : 0);
        for (var i = 0; i < lines.Count; i++)
            Push((new Line(now, Trunc(lines[i])), i == lines.Count - 1 ? endOffset : null));
    }

    static string Trunc(string t)
    {
        if (t.Length <= MaxText) return t;
        return t[..(char.IsHighSurrogate(t[MaxText - 1]) ? MaxText - 1 : MaxText)];
    }

    public bool Due(double? now = null)
    {
        var n = now ?? clock();
        if (Error != null || q.Count == 0 || n < retryAt) return false;
        return q.Count >= FlushLines || n - lastFlush >= FlushSecs;
    }

    void Done(List<(Line? entry, long? end)> batch)
    {
        foreach (var _ in batch) q.RemoveFirst();
        var last = batch.LastOrDefault(b => b.end != null).end;
        if (last != null) commit(last.Value);
    }

    /// <summary>Send one batch if due. done = batch removed from queue. error is set on 401/3xx.</summary>
    public (bool done, string? error, int? rulesVersion) Flush(double? now = null)
    {
        var n = now ?? clock();
        if (!Due(n)) return (false, null, null);
        var batch = q.Take(FlushLines).ToList();
        var lines = batch.Where(b => b.entry != null).Select(b => b.entry!).ToList();
        lastFlush = n;
        (int status, TimeSpan? ra, JsonNode? body) r = (200, null, null);
        if (lines.Count > 0)
        {
            var arr = new JsonArray();
            foreach (var l in lines) arr.Add(new JsonObject { ["at"] = l.At, ["text"] = l.Text });
            r = post("POST", url, token, new JsonObject
            {
                ["sent_at"] = (long)n,
                ["rules_version"] = RulesVersion,
                ["lines"] = arr,
            });
        }
        if (r.status is >= 200 and < 300)
        {
            Done(batch);
            backoff = BackoffMin;
            if (r.body?["events"] is JsonArray ev) onEvents?.Invoke((JsonArray)ev.DeepClone());
            if (r.body?["rules_version"] is JsonValue v && v.TryGetValue<int>(out var rv)) ServerRulesVersion = rv;
            return (true, null, ServerRulesVersion);
        }
        if (r.status == 401) Error = "re-pair";
        else if (r.status is >= 300 and < 400) Error = "bad api_base"; // blocked redirect, retrying won't help
        else if (r.status is 413 or 422) { Done(batch); return (true, null, null); } // dropped, not retried
        else
        {
            retryAt = n + Math.Max(backoff, r.ra?.TotalSeconds ?? 0);
            backoff = Math.Min(backoff * 2, BackoffMax);
        }
        return (false, Error, null);
    }
}

using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.Json.Serialization;

namespace PhoenixTray;

public class Rules
{
    public int? Version { get; set; }
    public List<string> Contains { get; set; } = new();
    [JsonExtensionData] public JsonObject? ExtensionData { get; set; }
}

public class AppConfig
{
    public string Token { get; set; } = "";
    public string ApiBase { get; set; } = "";
    public string? LogPath { get; set; }
    public bool Paused { get; set; }
    public string? BaseUrl { get; set; }
    [JsonExtensionData] public JsonObject? ExtensionData { get; set; }
}

public class AppState
{
    public string? Path { get; set; }
    public long Offset { get; set; }
    public int? GmodPid { get; set; }
    public int? LastRulesVersion { get; set; }
    public Rules? Rules { get; set; }
    public bool AutostartEnabledOnFirstRun { get; set; }
    // keeps Python's size_seen etc. so files round-trip
    [JsonExtensionData] public JsonObject? ExtensionData { get; set; }
}

public static class Store
{
    static readonly JsonSerializerOptions Opts = new() { PropertyNamingPolicy = JsonNamingPolicy.SnakeCaseLower };

    public static string AppDir()
    {
        var root = Environment.GetEnvironmentVariable("APPDATA");
        if (string.IsNullOrEmpty(root)) root = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
        var d = System.IO.Path.Combine(root, "PhoenixTray");
        Directory.CreateDirectory(d);
        return d;
    }

    /// <summary>name = "config.json" / "state.json". Missing or bad file -> defaults.</summary>
    public static T Load<T>(string name, string? dir = null) where T : new()
    {
        try
        {
            return JsonSerializer.Deserialize<T>(File.ReadAllText(System.IO.Path.Combine(dir ?? AppDir(), name)), Opts) ?? new T();
        }
        catch (Exception) { return new T(); } // IO, JSON syntax, wrong types, "null" -> defaults
    }

    public static void Save<T>(T obj, string name, string? dir = null)
    {
        dir ??= AppDir();
        Directory.CreateDirectory(dir);
        var path = System.IO.Path.Combine(dir, name);
        var tmp = path + ".tmp";
        File.WriteAllText(tmp, JsonSerializer.Serialize(obj, Opts));
        File.Move(tmp, path, overwrite: true);
    }

    /// <summary>Empty is allowed (unset). Else https, or http only for localhost/127.0.0.1.</summary>
    public static void ValidateUrl(string? url, string name = "api_base")
    {
        if (string.IsNullOrEmpty(url)) return;
        if (Uri.TryCreate(url, UriKind.Absolute, out var u)
            && (u.Scheme == "https" || (u.Scheme == "http" && (u.Host == "localhost" || u.Host == "127.0.0.1"))))
            return;
        throw new ArgumentException($"{name} must be https:// (or http://localhost for dev), got '{url}'; edit config.json");
    }
}

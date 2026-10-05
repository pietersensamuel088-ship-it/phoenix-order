using System.Text.Json;
using Xunit;

namespace PhoenixTray.Tests;

public class ConfigTests
{
    static string Tmp() => Directory.CreateTempSubdirectory("pt").FullName;

    [Fact]
    public void RoundTripKeepsUnknownKeys()
    {
        var d = Tmp();
        File.WriteAllText(Path.Combine(d, "state.json"),
            "{\"path\": \"C:\\\\gmod\\\\console.log\", \"offset\": 42, \"size_seen\": 99, \"gmod_pid\": 123, \"last_rules_version\": 3, " +
            "\"rules\": {\"version\": 3, \"contains\": [\"TURF WAR\"], \"future\": 1}, \"autostart_enabled_on_first_run\": true}");
        var s = Store.Load<AppState>("state.json", d);
        Assert.Equal(42, s.Offset);
        Assert.Equal(123, s.GmodPid);
        Assert.Equal("3", s.Rules!.Version); // old numeric versions still load
        Assert.Equal(new[] { "TURF WAR" }, s.Rules.Contains);
        Assert.True(s.AutostartEnabledOnFirstRun);
        Store.Save(s, "state.json", d);
        var text = File.ReadAllText(Path.Combine(d, "state.json"));
        Assert.Contains("\"size_seen\":99", text);
        Assert.Contains("\"future\":1", text);
        Assert.Contains("\"last_rules_version\":\"3\"", text);
        Assert.False(File.Exists(Path.Combine(d, "state.json.tmp")));
    }

    [Fact]
    public void Server_rules_response_with_a_hash_version_parses()
    {
        // the real production payload: the version is a hex hash string, not a number (a numeric type here dropped every rule fetch)
        var r = JsonSerializer.Deserialize<Rules>("{\"version\":\"ecd6241516b1\",\"contains\":[\"was tripped by\",\"[Printer]\"]}",
            new JsonSerializerOptions { PropertyNamingPolicy = JsonNamingPolicy.SnakeCaseLower })!;
        Assert.Equal("ecd6241516b1", r.Version);
        Assert.Equal(new[] { "was tripped by", "[Printer]" }, r.Contains);
    }

    [Theory]
    [InlineData("https://phoenix.sa1nt.xyz")]
    [InlineData("http://localhost:8080")]
    [InlineData("http://127.0.0.1:8080")]
    [InlineData("")]
    public void ValidateUrlAccepts(string url) => Store.ValidateUrl(url);

    [Theory]
    [InlineData("http://evil")]
    [InlineData("http://google.com")]
    [InlineData("http://localhost.evil.com")]
    [InlineData("ftp://localhost")]
    public void ValidateUrlRejects(string url)
    {
        var e = Assert.Throws<ArgumentException>(() => Store.ValidateUrl(url));
        Assert.Equal($"api_base must be https:// (or http://localhost for dev), got '{url}'; edit config.json", e.Message);
    }

    [Fact]
    public void LoadDefaultsWhenMissingOrBad()
    {
        var d = Tmp();
        var c = Store.Load<AppConfig>("config.json", d);
        Assert.Equal("", c.Token); Assert.Equal("", c.ApiBase); Assert.False(c.Paused); Assert.Null(c.LogPath);
        var s = Store.Load<AppState>("state.json", d);
        Assert.Equal(0, s.Offset); Assert.Null(s.Path); Assert.Null(s.Rules); Assert.False(s.AutostartEnabledOnFirstRun);
        File.WriteAllText(Path.Combine(d, "config.json"), "{not json");
        Assert.Equal("", Store.Load<AppConfig>("config.json", d).Token);
    }
}

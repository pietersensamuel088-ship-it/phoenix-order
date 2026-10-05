using System.Text.Json.Serialization;

namespace PhoenixTray;

// Minimal stub so Filtering compiles before Config.cs lands. Config slice: move/extend this there and delete this file.
public class Rules
{
    public int? Version { get; set; }
    public List<string> Contains { get; set; } = new();
    [JsonExtensionData] public Dictionary<string, System.Text.Json.JsonElement>? ExtensionData { get; set; }
}

using System.Diagnostics;
using System.Text.RegularExpressions;
using Microsoft.Win32;

namespace PhoenixTray.Core;

public static class Detector
{
    static readonly string LogRel = Path.Combine("garrysmod", "console.log");

    public static (int? pid, string? exePath) FindGmod()
    {
        foreach (var name in new[] { "gmod", "hl2" })
            foreach (var p in Process.GetProcessesByName(name))
            {
                string? exe = null;
                try { exe = p.MainModule?.FileName; } catch { }
                return (p.Id, exe);
            }
        return (null, null);
    }

    public static List<string> VdfLibraries(string text) =>
        Regex.Matches(text, "\"path\"\\s+\"([^\"]+)\"").Select(m => m.Groups[1].Value.Replace(@"\\", @"\")).ToList();

    public static List<string> SteamLogCandidates()
    {
        string? steam;
        try { steam = Registry.CurrentUser.OpenSubKey(@"Software\Valve\Steam")?.GetValue("SteamPath") as string; }
        catch { return new(); }
        if (string.IsNullOrEmpty(steam)) return new();
        var libs = new List<string> { steam };
        try { libs.AddRange(VdfLibraries(File.ReadAllText(Path.Combine(steam, "steamapps", "libraryfolders.vdf")))); }
        catch (IOException) { }
        catch (UnauthorizedAccessException) { }
        return libs.Select(l => Path.Combine(l, "steamapps", "common", "GarrysMod", LogRel)).ToList();
    }

    public static string? LogFromExe(string? exe)
    {
        if (string.IsNullOrEmpty(exe)) return null;
        for (var d = Path.GetDirectoryName(exe); d != null; d = Path.GetDirectoryName(d))
            if (File.Exists(Path.Combine(d, LogRel))) return Path.Combine(d, LogRel);
        return null;
    }

    /// <summary>(pid, logPath); pid null = GMod not running; logPath null = GMod up but log not found.</summary>
    public static (int? pid, string? logPath) Detect(string? configLogPath)
    {
        var (pid, exe) = FindGmod();
        if (pid == null) return (null, null);
        if (!string.IsNullOrEmpty(configLogPath)) return (pid, configLogPath);
        var p = LogFromExe(exe);
        if (p != null) return (pid, p);
        foreach (var c in SteamLogCandidates())
            if (File.Exists(c)) return (pid, c);
        return (pid, null);
    }
}

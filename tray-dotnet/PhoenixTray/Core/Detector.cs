using System.Diagnostics;
using System.Text.RegularExpressions;
using Microsoft.Win32;

namespace PhoenixTray.Core;

public static class Detector
{
    static readonly string LogRel = Path.Combine("garrysmod", "console.log");

    /// <summary>The main GMod process. GMod can run several gmod.exe processes (helpers); pick the oldest one so the pid stays
    /// the same between polls, otherwise a flipping pid looks like a new game run and the whole log gets re-read.</summary>
    public static (int? pid, string? exePath) FindGmod()
    {
        (int pid, string? exe, DateTime started)? best = null;
        foreach (var name in new[] { "gmod", "hl2" })
        {
            foreach (var p in Process.GetProcessesByName(name))
            {
                string? exe = null; var started = DateTime.MaxValue;
                try { exe = p.MainModule?.FileName; } catch { }
                try { started = p.StartTime; } catch { }
                if (best == null || started < best.Value.started) best = (p.Id, exe, started);
            }
            if (best != null) break;
        }
        return best == null ? (null, null) : (best.Value.pid, best.Value.exe);
    }

    /// <summary>log_path from config.json may be the console.log file, the garrysmod folder or the GarrysMod folder.
    /// Returns an existing file, or null so the caller falls back to auto-detection (a bad override must not block it).</summary>
    public static string? ResolveOverride(string? configured)
    {
        if (string.IsNullOrWhiteSpace(configured)) return null;
        var p = configured.Trim().Trim('"');
        if (File.Exists(p)) return p;
        if (!Directory.Exists(p)) return null;
        foreach (var c in new[] { Path.Combine(p, "console.log"), Path.Combine(p, LogRel) })
            if (File.Exists(c)) return c;
        return null;
    }

    /// <summary>Unix start time of a process (0 when unknown), used as the first time note of a GMod run.</summary>
    public static long StartUnix(int pid)
    {
        try { return new DateTimeOffset(Process.GetProcessById(pid).StartTime).ToUnixTimeSeconds(); } catch { return 0; }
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
        var over = ResolveOverride(configLogPath);
        if (over != null) return (pid, over);
        var p = LogFromExe(exe);
        if (p != null) return (pid, p);
        foreach (var c in SteamLogCandidates())
            if (File.Exists(c)) return (pid, c);
        return (pid, null);
    }
}

namespace PhoenixTray;

/// <summary>Plain-text trace of what the tray reads, keeps and sends (%APPDATA%\PhoenixTray\debug.log). Sink is null when off.
/// Only lines that matched the rules are written, never the whole console.log, and the token is never written.</summary>
public static class DebugLog
{
    public static Action<string>? Sink;
    public static void Write(string msg) => Sink?.Invoke(msg);
    public static string Short(string? s, int max = 160) => s == null ? "" : s.Length <= max ? s : s[..max] + "...";
}

public sealed class FileDebugLog
{
    const long MaxBytes = 1024 * 1024; // one rotation (debug.old.log), so it never grows past ~2 MB
    readonly string path;
    readonly object gate = new();
    public FileDebugLog(string dir) => path = System.IO.Path.Combine(dir, "debug.log");

    public void Write(string msg)
    {
        lock (gate)
        {
            try
            {
                if (File.Exists(path) && new FileInfo(path).Length > MaxBytes)
                    File.Move(path, System.IO.Path.ChangeExtension(path, ".old.log"), true);
                File.AppendAllText(path, $"{DateTime.Now:yyyy-MM-dd HH:mm:ss.fff}  {msg}{Environment.NewLine}");
            }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }
        }
    }
}

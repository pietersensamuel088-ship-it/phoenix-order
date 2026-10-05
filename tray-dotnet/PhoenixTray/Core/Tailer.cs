using System.Text;

namespace PhoenixTray;

public class ReadState
{
    public string? Path { get; set; }
    public long Offset { get; set; }
    public long Size { get; set; }
    public int? Gmod_pid { get; set; }
}

public static class Tailer
{
    const int Cap = 1024 * 1024;
    const int MaxLine = 1000;

    /// <summary>Complete new lines + new offset. Caller persists. First run (Path null): start at EOF.
    /// Other path, shrunk file or new pid: start at 0.</summary>
    public static (List<string> lines, long newOffset) Tail(string path, ReadState st, int? pidOverride)
    {
        var empty = new List<string>();
        using var f = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
        long size = f.Length, offset = st.Offset;
        if (st.Path == null) offset = size;
        else if (st.Path != path || size < offset || (st.Gmod_pid != null && pidOverride != st.Gmod_pid)) offset = 0;
        if (size <= offset) return (empty, offset);
        f.Seek(offset, SeekOrigin.Begin);
        var buf = new byte[(int)Math.Min(Cap, size - offset)];
        int n = 0, r;
        while (n < buf.Length && (r = f.Read(buf, n, buf.Length - n)) > 0) n += r;
        int end = Array.LastIndexOf(buf, (byte)'\n', n - 1);
        // ponytail: 1 MB without newline is skipped, not stalled on
        if (end < 0) return (empty, n == Cap ? offset + n : offset);
        var text = Encoding.UTF8.GetString(buf, 0, end + 1); // invalid bytes -> U+FFFD
        var lines = text.Split('\n').SkipLast(1).Select(l => Trunc(l.TrimEnd('\r'))).ToList();
        return (lines, offset + end + 1);
    }

    static string Trunc(string s)
    {
        if (s.Length <= MaxLine) return s;
        return s.Substring(0, char.IsHighSurrogate(s[MaxLine - 1]) ? MaxLine - 1 : MaxLine);
    }
}

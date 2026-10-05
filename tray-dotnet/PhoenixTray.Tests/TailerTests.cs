using System.Text;
using Xunit;

namespace PhoenixTray.Tests;

public class TailerTests : IDisposable
{
    readonly string _dir = Directory.CreateTempSubdirectory().FullName;
    string P => Path.Combine(_dir, "console.log");

    public void Dispose() => Directory.Delete(_dir, true);

    void Write(byte[] b) => File.WriteAllBytes(P, b);
    void Write(string s) => Write(Encoding.UTF8.GetBytes(s));
    void Append(string s) { using var f = new FileStream(P, FileMode.Append, FileAccess.Write, FileShare.ReadWrite); f.Write(Encoding.UTF8.GetBytes(s)); }

    [Fact]
    public void FirstRunStartsAtEof()
    {
        Write("old1\nold2\n");
        var (lines, off) = Tailer.Tail(P, new ReadState(), 1);
        Assert.Empty(lines);
        Assert.Equal(10, off);
    }

    [Fact]
    public void PartialLineHeldBackThenSent()
    {
        Write("a\nhal");
        var st = new ReadState { Path = P, Offset = 0, Gmod_pid = 1 };
        var (lines, off) = Tailer.Tail(P, st, 1);
        Assert.Equal(new[] { "a" }, lines);
        Assert.Equal(2, off);
        st.Offset = off;
        Append("f\r\n");
        (lines, off) = Tailer.Tail(P, st, 1);
        Assert.Equal(new[] { "half" }, lines);
        Assert.Equal(8, off);
    }

    [Fact]
    public void ShrinkResetsToZero()
    {
        Write("x\n");
        var st = new ReadState { Path = P, Offset = 100, Gmod_pid = 1 };
        var (lines, off) = Tailer.Tail(P, st, 1);
        Assert.Equal(new[] { "x" }, lines);
        Assert.Equal(2, off);
    }

    [Fact]
    public void PathChangeResetsToZero()
    {
        Write("x\n");
        var st = new ReadState { Path = "other", Offset = 1, Gmod_pid = 1 };
        Assert.Equal(new[] { "x" }, Tailer.Tail(P, st, 1).lines);
    }

    [Fact]
    public void NewPidResetsToZero()
    {
        Write("x\ny\n");
        var st = new ReadState { Path = P, Offset = 2, Gmod_pid = 1 };
        var (lines, off) = Tailer.Tail(P, st, 2);
        Assert.Equal(new[] { "x", "y" }, lines);
        Assert.Equal(4, off);
    }

    [Fact]
    public void OneMbWithoutNewlineIsSkipped()
    {
        Write(new string('a', 1024 * 1024 + 5));
        var st = new ReadState { Path = P, Offset = 0, Gmod_pid = 1 };
        var (lines, off) = Tailer.Tail(P, st, 1);
        Assert.Empty(lines);
        Assert.Equal(1024 * 1024, off);
        st.Offset = off;
        Append("\nok\n");
        (lines, off) = Tailer.Tail(P, st, 1);
        Assert.Equal(new[] { "aaaaa", "ok" }, lines);
    }

    [Fact]
    public void ShortChunkWithoutNewlineStaysPut()
    {
        Write("abc");
        var st = new ReadState { Path = P, Offset = 0, Gmod_pid = 1 };
        var (lines, off) = Tailer.Tail(P, st, 1);
        Assert.Empty(lines);
        Assert.Equal(0, off);
    }

    [Fact]
    public void LongLineTruncatedWithoutSplittingSurrogate()
    {
        // 999 'a' + emoji (surrogate pair at 999/1000) -> must cut to 999
        Write(new string('a', 999) + "\U0001F525" + "tail\n" + new string('b', 1500) + "\n");
        var st = new ReadState { Path = P, Offset = 0, Gmod_pid = 1 };
        var lines = Tailer.Tail(P, st, 1).lines;
        Assert.Equal(999, lines[0].Length);
        Assert.False(char.IsHighSurrogate(lines[0][^1]));
        Assert.Equal(1000, lines[1].Length);
    }

    [Fact]
    public void InvalidUtf8Replaced()
    {
        Write(new byte[] { (byte)'a', 0xFF, 0xFE, (byte)'b', (byte)'\n' });
        var st = new ReadState { Path = P, Offset = 0, Gmod_pid = 1 };
        var lines = Tailer.Tail(P, st, 1).lines;
        Assert.Single(lines);
        Assert.Contains('�', lines[0]);
        Assert.StartsWith("a", lines[0]);
        Assert.EndsWith("b", lines[0]);
    }

    [Fact]
    public void ReadsWhileWriterHoldsFileOpen()
    {
        using var w = new FileStream(P, FileMode.Create, FileAccess.Write, FileShare.Read);
        w.Write(Encoding.UTF8.GetBytes("hi\n"));
        w.Flush();
        var st = new ReadState { Path = P, Offset = 0, Gmod_pid = 1 };
        Assert.Equal(new[] { "hi" }, Tailer.Tail(P, st, 1).lines);
    }

    [Fact]
    public void FilterCaseSensitiveContains()
    {
        var rules = new Rules { Contains = new() { "TURF WAR" } };
        var res = Filtering.Apply(new[] { "TURF WAR started", "turf war lower", "other" }, rules);
        Assert.Equal(new[] { "TURF WAR started" }, res);
    }

    [Fact]
    public void FilterEmptyOrNullRulesUsesBuiltInDefaultsNotEverything()
    {
        var l = new[] { "a", "b", "[Printer] You withdrew $5" };
        var want = new[] { "[Printer] You withdrew $5" };
        Assert.Equal(want, Filtering.Apply(l, null));
        Assert.Equal(want, Filtering.Apply(l, new Rules()));
    }
}

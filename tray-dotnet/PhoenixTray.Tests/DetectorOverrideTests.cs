using PhoenixTray.Core;
using Xunit;

namespace PhoenixTray.Tests;

public class DetectorOverrideTests
{
    static string Tmp() => Directory.CreateTempSubdirectory("po").FullName;

    [Fact]
    public void Override_accepts_the_file_the_garrysmod_folder_and_the_GarrysMod_folder()
    {
        var root = Tmp(); var gm = Directory.CreateDirectory(Path.Combine(root, "garrysmod")).FullName;
        var file = Path.Combine(gm, "console.log"); File.WriteAllText(file, "x");
        Assert.Equal(file, Detector.ResolveOverride(file));
        Assert.Equal(file, Detector.ResolveOverride(gm));   // the user's config pointed at the garrysmod folder
        Assert.Equal(file, Detector.ResolveOverride(root)); // or the GarrysMod install folder
        Assert.Equal(file, Detector.ResolveOverride($"\"{file}\"")); // pasted with quotes
    }

    [Fact]
    public void A_bad_override_returns_null_so_auto_detection_still_runs()
    {
        Assert.Null(Detector.ResolveOverride(null));
        Assert.Null(Detector.ResolveOverride("  "));
        Assert.Null(Detector.ResolveOverride(Path.Combine(Tmp(), "nope", "console.log")));
        Assert.Null(Detector.ResolveOverride(Tmp())); // an existing folder without a console.log
    }

    [Fact]
    public void Old_state_is_not_resumed_so_old_lines_are_not_sent_as_live_alerts()
    {
        var now = new DateTime(2026, 10, 5, 12, 0, 0, DateTimeKind.Utc);
        Assert.False(Resume.ShouldSkipBacklog(now.AddSeconds(-5), now));   // quick crash restart keeps its place
        Assert.False(Resume.ShouldSkipBacklog(now.AddMinutes(-2), now));
        Assert.True(Resume.ShouldSkipBacklog(now.AddMinutes(-3), now));    // started after a gap: begin at the end of the log
        Assert.True(Resume.ShouldSkipBacklog(DateTime.MinValue.AddYears(1600), now)); // no state file yet
    }
}

namespace PhoenixTray;

public static class Resume
{
    public static readonly TimeSpan MaxGap = TimeSpan.FromMinutes(2);

    /// <summary>True when the saved read position is too old to resume from. Lines GMod logged while the tray was not running
    /// would be sent as if they just happened (old scanner trips and kills as live alerts), so a start after a gap begins at the
    /// end of the log. A quick crash restart keeps its position. "Re-read log" imports the past on purpose.</summary>
    public static bool ShouldSkipBacklog(DateTime stateWrittenUtc, DateTime nowUtc) => nowUtc - stateWrittenUtc > MaxGap;
}

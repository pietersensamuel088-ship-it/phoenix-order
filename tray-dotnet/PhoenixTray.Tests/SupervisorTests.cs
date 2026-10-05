using PhoenixTray.Core;
using Xunit;

public class SupervisorTests
{
    // runs[i] = (exit code, run duration in fake seconds); returns the sleep delays requested
    static List<double> Run(params (int rc, double dur)[] runs)
    {
        var i = 0; double t = 0; var sleeps = new List<double>();
        Supervisor.Supervise(() => { var r = runs[i++]; t += r.dur; return r.rc; }, sleeps.Add, () => t);
        return sleeps;
    }

    [Fact] public void BackoffSequenceCapsAt30() =>
        Assert.Equal(new double[] { 2, 4, 8, 16, 30, 30 }, Run((1, 1), (1, 1), (1, 1), (1, 1), (1, 1), (1, 1), (0, 1)));

    [Fact] public void ResetsAfterLongRun() =>
        Assert.Equal(new double[] { 2, 4, 2, 4 }, Run((1, 1), (1, 1), (1, 61), (1, 1), (0, 1)));

    [Fact] public void CleanExitReturnsWithoutSleep() => Assert.Empty(Run((0, 1)));
}

namespace PhoenixTray.Core;

public static class Supervisor
{
    /// <summary>Run until run() returns 0 (Quit). Crashes restart after 2,4,8..maxDelay s; a run over 60s resets to 2s.</summary>
    public static void Supervise(Func<int> run, Action<double> sleep, Func<double> now, double maxDelay = 30)
    {
        double delay = 1;
        while (true)
        {
            var started = now();
            if (run() == 0) return;
            delay = now() - started > 60 ? 2 : Math.Min(delay * 2, maxDelay);
            sleep(delay);
        }
    }
}

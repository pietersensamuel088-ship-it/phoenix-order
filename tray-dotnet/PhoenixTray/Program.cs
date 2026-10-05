using System.Diagnostics;
using PhoenixTray.Core;

namespace PhoenixTray;

static class Program
{
    [STAThread]
    static int Main(string[] args)
    {
        // Config validation + loading lives in TrayApp's ctor (ValidateUrl on api_base/base_url right after Load).
        Application.SetUnhandledExceptionMode(UnhandledExceptionMode.CatchException);
        Application.ThreadException += (_, e) => CrashLog.Write(e.Exception); // log, keep running
        TaskScheduler.UnobservedTaskException += (_, e) => { CrashLog.Write(e.Exception); e.SetObserved(); };
        AppDomain.CurrentDomain.UnhandledException += (_, e) =>
        {
            if (e.ExceptionObject is Exception ex) CrashLog.Write(ex);
            Environment.Exit(1); // supervisor relaunches
        };

        if (args.Contains("--worker"))
        {
            ApplicationConfiguration.Initialize();
            Application.Run(new TrayApp());
            return 0; // Quit
        }

        // Supervisor: single instance, relaunches the worker on crash; worker exit 0 (Quit) ends it.
        using var mutex = new Mutex(true, @"Local\PhoenixTray.Instance", out var owned);
        if (!owned) return 0;
        var exe = Environment.ProcessPath!;
        Supervisor.Supervise(
            () =>
            {
                using var p = Process.Start(new ProcessStartInfo(exe, "--worker") { UseShellExecute = false, CreateNoWindow = true })!;
                p.WaitForExit();
                return p.ExitCode;
            },
            s => Thread.Sleep((int)(s * 1000)),
            () => Environment.TickCount64 / 1000.0);
        return 0;
    }
}

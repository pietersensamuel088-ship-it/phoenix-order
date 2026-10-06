using System.Diagnostics;
using System.Net.Http.Headers;
using System.Reflection;
using System.Text.Json;
using System.Runtime.InteropServices;
using Microsoft.Win32;
using PhoenixTray.Core;

namespace PhoenixTray;

public static class CrashLog
{
    /// <summary>ISO time, type, message, stack. Never throws.</summary>
    public static void Write(Exception e, string? dir = null)
    {
        try
        {
            File.AppendAllText(Path.Combine(dir ?? Store.AppDir(), "crash.log"),
                $"{DateTime.Now:O} {e.GetType().FullName}: {e.Message}\n{e.StackTrace}\n\n");
        }
        catch { }
    }
}

public class TrayApp : ApplicationContext
{
    public const string DefaultApi = "https://phoenix.sa1nt.xyz";
    const string RunKey = @"Software\Microsoft\Windows\CurrentVersion\Run";
    const double DetectSecs = 5, BeatSecs = 30, RulesEverySecs = 3600, RulesRetryAfterFailureSecs = 300; // rules rarely change: hourly, and built-in defaults cover a failed fetch
    static readonly Color Grey = Color.FromArgb(128, 128, 128), Orange = Color.FromArgb(255, 106, 0), Red = Color.FromArgb(210, 30, 30);

    [DllImport("user32.dll")] static extern bool DestroyIcon(IntPtr h);

    static readonly HttpClient Hc = MakeHttp();
    static HttpClient MakeHttp()
    {
        var c = new HttpClient(new HttpClientHandler { AllowAutoRedirect = false }) { Timeout = TimeSpan.FromSeconds(15) };
        c.DefaultRequestHeaders.UserAgent.ParseAdd("PhoenixTray/" + Version);
        return c;
    }
    public static string Version
    {
        get { var v = Assembly.GetExecutingAssembly().GetName().Version; return v == null ? "1.0.0" : $"{v.Major}.{v.Minor}.{v.Build}"; }
    }

    // seams for tests
    public Func<string?, (int? pid, string? logPath)> Detect = Detector.Detect;
    public Func<HttpClient, string, string, string, string, bool, bool> Beat; // default set in ctor (needs Rereader)
    public readonly LogRereader Rereader = new();
    public Func<HttpClient, string, string, (bool ok, string message)> TestFn = (h, url, tok) => Heartbeat.SendTest(h, url, tok);
    public Sender.Post? PostFn;
    public Func<double> Clock = () => Environment.TickCount64 / 1000.0;
    public Action<string> Open = u => Process.Start(new ProcessStartInfo(u) { UseShellExecute = true });

    readonly string dir, runValue;
    readonly object gate = new();
    readonly ManualResetEvent stop = new(false);
    readonly NotifyIcon icon;
    readonly Control ui = new();
    readonly ToolStripMenuItem statusItem = new("Starting") { Enabled = false };
    readonly ToolStripMenuItem pauseItem = new("Pause");
    readonly ToolStripMenuItem autostartItem = new("Start with Windows");
    readonly ToolStripMenuItem debugItem = new("Write debug log");
    readonly ReadState read;
    static readonly Dictionary<Color, Icon> Icons = new();

    public AppConfig Cfg;
    public AppState St;
    public string? CfgError { get; private set; }
    public string State { get; private set; } = "waiting";
    public string Label { get; private set; } = "Starting";
    public PairForm? PairForm { get; private set; }
    public ContextMenuStrip Menu { get; }

    public readonly VoiceFeed Feed = new();
    public VoiceForm? VoiceForm { get; private set; }
    Sender? sender;
    bool rereading, rejectLogged;
    int rereadLines;
    int? pid; string? log;
    double lastDetect = double.NegativeInfinity, lastBeat = double.NegativeInfinity, nextFetch = double.NegativeInfinity, lastNote = double.NegativeInfinity;
    TimeAnchors anchors = new(); string anchorRun = "";

    public TrayApp(string? dir = null, string runValue = "PhoenixTray", bool startWorker = true)
    {
        this.dir = dir ?? Store.AppDir();
        this.runValue = runValue;
        Beat = (h, url, tok, ver, st, gmod) =>
        {
            var done = Rereader.DoneToSend;
            var (ok, rr) = Heartbeat.SendRe(h, url, tok, ver, st, gmod, done);
            DebugLog.Write($"heartbeat state={st} gmod={gmod} -> {(ok ? "ok" : "failed")}{(rr ? ", server asks for a re-read" : "")}");
            Rereader.OnHeartbeat(ok, done, rr);
            return ok;
        };
        Cfg = Store.Load<AppConfig>("config.json", this.dir);
        St = Store.Load<AppState>("state.json", this.dir);
        if (Cfg.Debug != false) { var fl = new FileDebugLog(this.dir); DebugLog.Sink = fl.Write; }
        DebugLog.Write($"start v{Version} api={Api} log_path={Cfg.LogPath ?? "(auto)"} paired={!string.IsNullOrEmpty(Cfg.Token)} paused={Cfg.Paused} saved offset={St.Offset}");
        read = new ReadState { Path = St.Path, Offset = St.Offset, Gmod_pid = St.GmodPid };
        if (Resume.ShouldSkipBacklog(File.GetLastWriteTimeUtc(System.IO.Path.Combine(this.dir, "state.json")), DateTime.UtcNow))
            { read.Path = null; DebugLog.Write("saved position is old: starting at the end of the log (no old lines as live alerts)"); } // first-run behaviour
        try
        {
            // Store.Load doesn't validate; do it now so a bad config shows up at startup
            Store.ValidateUrl(Cfg.ApiBase, "api_base");
            Store.ValidateUrl(Cfg.BaseUrl, "base_url");
        }
        catch (ArgumentException e)
        {
            CfgError = e.Message;
            CrashLog.Write(e, this.dir);
        }

        _ = ui.Handle; // so worker threads can BeginInvoke onto the UI thread
        autostartItem.Click += (_, _) => ToggleAutostart();
        debugItem.Click += (_, _) => ToggleDebug();
        Menu = new ContextMenuStrip();
        Menu.Items.AddRange(new ToolStripItem[]
        {
            statusItem,
            new ToolStripSeparator(),
            Item("Discover logs", ShowVoice),
            Item("Pair...", Pair),
            Wire(pauseItem, TogglePause),
            Item("Refresh rules", () => Task.Run(FetchRules)),
            Item("Send test", SendTest),
            Item("Re-read log", ReReadLog),
            Item("Open log folder", () => Open(log != null ? System.IO.Path.GetDirectoryName(log) ?? this.dir : this.dir)),
            Item("Open debug log", OpenDebugLog),
            debugItem,
            Item("Open Member site", () => Open(BaseUrl + "/member")),
            Item("Open Staff site", () => Open(BaseUrl + "/command-center")),
            Item("About", () => Open(BaseUrl + "/about")),
            autostartItem,
            Item("Quit", Quit),
        });
        ModernMenuRenderer.Apply(Menu);
        Menu.Opening += (_, _) => { pauseItem.Text = Cfg.Paused ? "Resume" : "Pause"; autostartItem.Checked = AutostartOn(); debugItem.Checked = Cfg.Debug != false; };
        Menu.Opened += (_, _) => // nudge back on-screen if it clips under the taskbar / monitor edge
        {
            var wa = Screen.GetWorkingArea(Menu.Bounds);
            var b = Menu.Bounds;
            int x = Math.Max(wa.Left, Math.Min(b.X, wa.Right - b.Width)), y = Math.Max(wa.Top, Math.Min(b.Y, wa.Bottom - b.Height));
            if (x != b.X || y != b.Y) Menu.Location = new Point(x, y);
        };

        icon = new NotifyIcon { ContextMenuStrip = Menu, Icon = IconFor(Grey), Text = "PhoenixTray", Visible = true };

        if (!St.AutostartEnabledOnFirstRun) // missing state.json = first run; flag false -> enable once
        {
            if (!AutostartOn()) ToggleAutostart();
            St.AutostartEnabledOnFirstRun = true;
            Store.Save(St, "state.json", this.dir);
        }
        RefreshAutostartPath();
        if (CfgError != null) Set("error", "Configuration error: " + CfgError);

        if (startWorker)
        {
            if (!string.IsNullOrEmpty(Cfg.Token)) Task.Run(FetchRules);
            // Not paired yet: open the pairing window right away instead of waiting for a menu click.
            else if (CfgError == null) ui.BeginInvoke(new Action(Pair));
            new Thread(() =>
            {
                while (!stop.WaitOne(1000))
                    try { Tick(); } catch (Exception e) { CrashLog.Write(e, this.dir); Set("error", $"{e.GetType().Name}: {e.Message}"); }
            }) { IsBackground = true }.Start();
        }
    }

    static ToolStripMenuItem Item(string text, Action a) => Wire(new ToolStripMenuItem(text), a);
    static ToolStripMenuItem Wire(ToolStripMenuItem i, Action a) { i.Click += (_, _) => a(); return i; }

    string Api => string.IsNullOrEmpty(Cfg.ApiBase) ? DefaultApi : Cfg.ApiBase.TrimEnd('/');
    public string BaseUrl
    {
        get
        {
            if (!string.IsNullOrEmpty(Cfg.BaseUrl)) return Cfg.BaseUrl.TrimEnd('/');
            return Uri.TryCreate(Api, UriKind.Absolute, out var u) ? u.GetLeftPart(UriPartial.Authority) : DefaultApi;
        }
    }

    // --- status / icon ---
    static Icon IconFor(Color c)
    {
        lock (Icons)
        {
            if (Icons.TryGetValue(c, out var i)) return i;
            using var bmp = new Bitmap(32, 32);
            using (var g = Graphics.FromImage(bmp))
            {
                g.SmoothingMode = System.Drawing.Drawing2D.SmoothingMode.AntiAlias;
                using var b = new SolidBrush(c);
                g.FillEllipse(b, 3, 3, 26, 26);
            }
            var h = bmp.GetHicon();
            i = (Icon)Icon.FromHandle(h).Clone(); // clone owns its copy, so the raw handle can go
            DestroyIcon(h);
            return Icons[c] = i;
        }
    }

    public void Set(string state, string label)
    {
        if (label != Label) DebugLog.Write($"status: {state} - {label}");
        State = state; Label = label;
        var color = state == "connected" ? Orange : state == "error" ? Red : Grey;
        try
        {
            ui.BeginInvoke(new Action(() =>
            {
                statusItem.Text = label;
                icon.Icon = IconFor(color);
                icon.Text = ("PhoenixTray - " + label)[..Math.Min(63, 14 + label.Length)]; // NotifyIcon.Text max 63
            }));
        }
        catch (InvalidOperationException) { } // handle gone (quitting)
    }

    // --- worker ---
    void Commit(long offset)
    {
        St.Path = read.Path; St.Offset = offset; St.GmodPid = read.Gmod_pid;
        Store.Save(St, "state.json", dir);
    }

    Sender NewSender() => new(Api, Cfg.Token, Commit, St.LastRulesVersion, PostFn, Clock, Feed.AddServer);

    /// <summary>One worker iteration (called every ~1s): detect (5s), tail, filter, send, heartbeat (30s).</summary>
    public void Tick()
    {
        bool beat = false, gmod;
        string beatState;
        lock (gate)
        {
            var now = Clock();
            if (CfgError != null) { Set("error", "Configuration error: " + CfgError); return; }
            if (now - lastDetect >= DetectSecs)
            {
                lastDetect = now; var (p0, l0) = (pid, log); (pid, log) = Detect(Cfg.LogPath);
                if (p0 != pid || l0 != log) DebugLog.Write($"detect: gmod pid={(pid?.ToString() ?? "none")} log={log ?? "(not found)"}");
            }
            Step();
            gmod = pid != null;
            beatState = Cfg.Paused ? "paused" : State;
            if (!string.IsNullOrEmpty(Cfg.Token) && now - lastBeat >= BeatSecs) { lastBeat = now; beat = true; }
        }
        if (beat) Beat(Hc, Api, Cfg.Token, Version, beatState, gmod); // outside the lock: up to 15s of network
    }

    void Step()
    {
        if (string.IsNullOrEmpty(Cfg.Token)) { Set("waiting", "Not paired"); return; }
        if (Cfg.Paused) { Set("waiting", "Paused"); return; }
        var s = sender ??= NewSender();
        if (s.Error != null) { RejectNote(s.Error); Set("error", ErrText(s.Error)); return; }
        if (pid == null) { Set("waiting", "Waiting for GMod"); return; }
        if (log == null || !File.Exists(log)) { Set("error", "console.log not found - start GMod with -condebug (or set log_path in config.json)"); return; }
        if (read.Gmod_pid != null && read.Gmod_pid != pid) s = sender = NewSender(); // new run: old queued lines are stale

        if (Rereader.TakeReset())
        {
            s = sender = NewSender(); read.Path = log; read.Offset = 0; read.Gmod_pid = pid; Commit(0); // queued lines are re-read anyway
            rereadLines = 0; rereading = true;
            Feed.Add("Other", "Re-read started");
        }
        var re = Rereader.Active;
        var prev = read.Offset;
        NoteTime();
        var (lines, off, ends) = re && s.Count > 0 ? (new List<string>(), prev, new List<long>()) : Tailer.TailWithEnds(log, read, pid); // re-read: drain queue before next chunk (no overflow drops)
        var first = read.Path == null;
        read.Path = log; read.Offset = off; read.Gmod_pid = pid;
        if (first) Commit(off);
        if (lines.Count > 0)
        {
            var kept = new List<string>(); var times = new List<long>(); var now = Clock();
            for (var i = 0; i < lines.Count; i++)
            {
                if (Filtering.Apply(new[] { lines[i] }, St.Rules).Count == 0) continue;
                // the server merges sits within 20s of each other; a re-sent history of them would double-count
                if (re && lines[i].Trim() == "PO_SIT_TAKEN") continue;
                kept.Add(lines[i]);
                if (re && i < ends.Count) times.Add((long)(now - (UnixNow() - anchors.Estimate(ends[i], UnixNow())))); // probable write time from the minute notes, as an age on the tray clock
            }
            DebugLog.Write($"read {lines.Count} new line(s), offset {prev}->{off}, {kept.Count} match the rules{(re ? " (re-read)" : "")}");
            foreach (var k in kept) DebugLog.Write($"  match: {DebugLog.Short(k, 200)}");
            rereadLines += lines.Count;
            s.Add(kept, off, re, re ? times : null);
        }
        s.Flush();
        if (re && s.Count == 0 && lines.Count == 0 && off == prev)
        {
            Rereader.Caught();
            if (rereading) { rereading = false; Feed.Add("Other", $"Re-read finished: {rereadLines} lines"); }
        }
        if (Clock() >= nextFetch) FetchRules(); // first tick after start, then hourly (menu: Refresh rules fetches right away)
        if (s.Error != null) { RejectNote(s.Error); Set("error", ErrText(s.Error)); }
        else if (s.Backoff > Sender.BackoffMin) Set("error", "Backend unreachable, retrying");
        else Set("connected", "Connected");
    }

    void RejectNote(string e)
    {
        if (e != "re-pair" || rejectLogged) return;
        rejectLogged = true;
        Feed.Add("Pairing", "Token rejected - re-pair");
    }

    static double UnixNow() => DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() / 1000.0; // wall clock; Clock() is a relative timer (only ages matter to the server)

    /// <summary>Once a minute while GMod runs: note (log size, time) in anchors.json. A new GMod run starts a new set, seeded with the process start time.</summary>
    void NoteTime()
    {
        if (pid is not int p || log == null) return;
        var start = Detector.StartUnix(p);
        var run = $"{p}:{start}";
        if (run != anchorRun)
        {
            anchorRun = run;
            string? json = null; try { json = File.ReadAllText(System.IO.Path.Combine(dir, "anchors.json")); } catch (IOException) { }
            anchors = TimeAnchors.FromJson(json, run);
            if (anchors.Count == 0 && start > 0) anchors.Add(0, start);
            lastNote = double.NegativeInfinity;
        }
        var now = Clock();
        if (now - lastNote < 60) return;
        lastNote = now;
        try { anchors.Add(new FileInfo(log).Length, UnixNow()); File.WriteAllText(System.IO.Path.Combine(dir, "anchors.json"), anchors.ToJson(run)); }
        catch (IOException) { }
        catch (UnauthorizedAccessException) { }
    }

    static string ErrText(string e) => e == "re-pair" ? "Token rejected - re-pair" : "Redirect blocked - check api_base";

    public void FetchRules()
    {
        lock (gate)
        {
            if (string.IsNullOrEmpty(Cfg.Token) || CfgError != null) return;
            nextFetch = Clock() + RulesRetryAfterFailureSecs; // pushed out to an hour only after a good answer
            var (status, _, body) = (PostFn ?? new Sender.Post(Http.Send))("GET", Api + "/api/member/console-filter-rules", Cfg.Token, null);
            DebugLog.Write($"rules fetch -> HTTP {status} {DebugLog.Short(body?.ToJsonString(), 300)}");
            if (status == 200 && body != null)
            {
                nextFetch = Clock() + RulesEverySecs;
                try
                {
                    var fresh = body.Deserialize<Rules>(new JsonSerializerOptions { PropertyNameCaseInsensitive = true });
                    if (fresh?.Contains is { Count: > 0 }) // never replace working rules with an empty set
                    {
                        St.Rules = fresh;
                        St.LastRulesVersion = fresh.Version;
                        Store.Save(St, "state.json", dir);
                    }
                }
                catch (JsonException) { }
            }
            else if (status == 401) Set("error", "Token rejected - re-pair");
        }
    }

    // --- menu actions (UI thread) ---
    public void Pair()
    {
        if (CfgError != null) return;
        if (PairForm != null && !PairForm.IsDisposed) { PairForm.Activate(); return; }
        var f = PairForm = new PairForm(BaseUrl, OnToken);
        f.FormClosed += (_, _) => { if (PairForm == f) PairForm = null; };
        f.Show();
    }

    void OnToken(string token) => Task.Run(() =>
    {
        lock (gate)
        {
            Cfg.Token = token;
            Store.Save(Cfg, "config.json", dir);
            sender = null; rejectLogged = false;
            Feed.Add("Pairing", "Paired");
            FetchRules();
            if (State != "error") Set("connected", "Paired");
        }
    });

    public void ShowVoice()
    {
        if (VoiceForm != null && !VoiceForm.IsDisposed) { VoiceForm.Activate(); return; }
        var f = VoiceForm = new VoiceForm(Feed);
        f.FormClosed += (_, _) => { if (VoiceForm == f) VoiceForm = null; };
        f.Show();
    }

    public void TogglePause()
    {
        if (CfgError != null) return;
        Cfg.Paused = !Cfg.Paused; // plain bool write; no lock so the menu never waits on network
        Store.Save(Cfg, "config.json", dir);
    }

    public void SendTest()
    {
        if (string.IsNullOrEmpty(Cfg.Token)) { Balloon("Not paired - use Pair... first", false); return; }
        var (api, tok) = (Api, Cfg.Token);
        Task.Run(() =>
        {
            var (ok, msg) = TestFn(Hc, api, tok);
            Balloon(msg, ok);
        });
    }

    public void ReReadLog() => Rereader.Start(); // heartbeat-driven: next Tick resets offset to 0, no API call

    void Balloon(string msg, bool ok)
    {
        try { ui.BeginInvoke(new Action(() => icon.ShowBalloonTip(10000, "PhoenixTray Test", msg, ok ? ToolTipIcon.Info : ToolTipIcon.Warning))); }
        catch (InvalidOperationException) { }
    }

    public bool AutostartOn()
    {
        using var k = Registry.CurrentUser.OpenSubKey(RunKey);
        return k?.GetValue(runValue) != null;
    }

    /// <summary>Autostart that is on keeps pointing at the exe that is running, so a re-download to another folder
    /// (or the old Python tray's entry) doesn't leave Windows launching a stale path. Off stays off.</summary>
    public void RefreshAutostartPath()
    {
        try
        {
            using var k = Registry.CurrentUser.CreateSubKey(RunKey);
            var want = $"\"{Environment.ProcessPath}\"";
            if (k.GetValue(runValue) is string have && have != want) k.SetValue(runValue, want);
        }
        catch (Exception e) when (e is System.Security.SecurityException or UnauthorizedAccessException or IOException) { }
    }

    void OpenDebugLog()
    {
        var f = System.IO.Path.Combine(dir, "debug.log");
        if (!File.Exists(f)) File.WriteAllText(f, "");
        try { Process.Start(new ProcessStartInfo("notepad.exe", $"\"{f}\"") { UseShellExecute = true }); } catch (Exception e) when (e is System.ComponentModel.Win32Exception or InvalidOperationException) { }
    }

    void ToggleDebug()
    {
        lock (gate)
        {
            Cfg.Debug = Cfg.Debug == false; // off -> on, otherwise (on or unset) -> off
            Store.Save(Cfg, "config.json", dir);
            DebugLog.Sink = Cfg.Debug == false ? null : new FileDebugLog(dir).Write;
            DebugLog.Write("debug log switched on");
        }
    }

    public void ToggleAutostart()
    {
        using var k = Registry.CurrentUser.CreateSubKey(RunKey);
        if (k.GetValue(runValue) != null) k.DeleteValue(runValue, false);
        else k.SetValue(runValue, $"\"{Environment.ProcessPath}\"");
    }

    public void Quit()
    {
        stop.Set();
        if (!string.IsNullOrEmpty(Cfg.Token) && CfgError == null)
        {
            // last heartbeat "paused": the browser picker takes over at once instead of waiting out the 90s
            var (api, tok, gmod) = (Api, Cfg.Token, pid != null);
            try { Task.Run(() => Beat(Hc, api, tok, Version, "paused", gmod)).Wait(2000); } catch { }
        }
        icon.Visible = false;
        icon.Dispose();
        ExitThread();
    }
}

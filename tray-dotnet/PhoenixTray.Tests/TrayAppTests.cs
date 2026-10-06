using System.Net.Http;
using System.Text.Json.Nodes;
using Microsoft.Win32;
using Xunit;

namespace PhoenixTray.Tests;

public class TrayAppTests
{
    // WinForms needs an STA thread
    static void Sta(Action a)
    {
        Exception? err = null;
        var t = new Thread(() => { try { a(); } catch (Exception e) { err = e; } });
        t.SetApartmentState(ApartmentState.STA);
        t.Start(); t.Join();
        if (err != null) throw new Exception(err.Message, err);
    }

    static void WithApp(Action<TrayApp, string> body, string token = "tok")
    {
        var dir = Path.Combine(Path.GetTempPath(), "ptray-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(dir);
        var run = "PhoenixTrayTest_" + Guid.NewGuid().ToString("N");
        File.WriteAllText(Path.Combine(dir, "config.json"), $"{{\"token\":\"{token}\",\"api_base\":\"http://localhost:1\"}}");
        Sta(() =>
        {
            var app = new TrayApp(dir, run, startWorker: false);
            try { body(app, dir); }
            finally
            {
                if (app.AutostartOn()) app.ToggleAutostart();
                app.Quit();
                try { Directory.Delete(dir, true); } catch { }
            }
        });
    }

    [Fact]
    public void PairForm_is_modeless_and_topmost()
    {
        Sta(() =>
        {
            using var f = new PairForm("https://x.test", _ => { });
            Assert.True(f.TopMost);
            f.Show();
            Assert.True(f.Visible);
            Assert.False(f.Modal);
        });
    }

    [Fact]
    public void Pair_twice_reuses_form_and_clears_on_close()
    {
        WithApp((app, _) =>
        {
            app.Pair();
            var first = app.PairForm;
            Assert.NotNull(first);
            app.Pair();
            Assert.Same(first, app.PairForm);
            first!.Close();
            Assert.Null(app.PairForm);
        });
    }

    [Fact]
    public void Tick_tails_filters_sends_and_heartbeats_every_30s()
    {
        WithApp((app, dir) =>
        {
            var log = Path.Combine(dir, "console.log");
            File.WriteAllText(log, "old\n");
            double t = 1000;
            var posts = new List<JsonNode?>();
            var beats = new List<string>();
            app.Clock = () => t;
            app.Detect = _ => (42, log);
            app.PostFn = (m, u, tok, body) => { posts.Add(body); return (200, null, null); };
            app.Beat = (h, u, tok, ver, st, gmod) => { beats.Add($"{st}/{gmod}"); return true; };
            app.St.Rules = new Rules { Contains = { "KILL" } };

            app.Tick(); // first run: start at EOF, heartbeat #1
            File.AppendAllText(log, "KILL a\nchatter\n");
            t += 3; app.Tick(); // tail + queue
            t += 3; app.Tick(); // flush due (>2s)

            var sent = posts.Select(p => p!.ToJsonString()).ToList();
            Assert.Contains(sent, s => s.Contains("KILL a") && !s.Contains("chatter") && !s.Contains("old"));
            Assert.Equal("connected", app.State);
            Assert.Single(beats); // only 6s passed since first beat
            t += 30; app.Tick();
            Assert.Equal(2, beats.Count);
            Assert.Equal("connected/True", beats[1]);
        });
    }

    [Fact]
    public void Pause_toggles_worker_and_persists()
    {
        WithApp((app, dir) =>
        {
            app.Detect = _ => (null, null);
            app.Tick(); Assert.Equal("Waiting for GMod", app.Label);
            app.TogglePause();
            app.Tick(); Assert.Equal("Paused", app.Label);
            Assert.Contains("\"paused\":true", File.ReadAllText(Path.Combine(dir, "config.json")));
            app.TogglePause();
            app.Tick(); Assert.Equal("Waiting for GMod", app.Label);
        });
    }

    [Fact]
    public void Menu_actions_run_without_crashing()
    {
        WithApp((app, _) =>
        {
            var opened = new List<string>();
            var tested = new ManualResetEventSlim();
            app.Open = opened.Add;
            app.PostFn = (m, u, t, b) => (200, null, JsonNode.Parse("{\"version\":3,\"contains\":[\"A\"]}"));
            app.TestFn = (h, u, t) => { tested.Set(); return (true, "ok"); };

            foreach (var item in app.Menu.Items.OfType<ToolStripMenuItem>().Where(i => i.Enabled && i.Text != "Quit" && i.Text != "Start with Windows" && i.Text != "Open log folder" && i.Text != "Open debug log"))
                item.PerformClick();

            Assert.True(tested.Wait(5000));
            Assert.Contains("http://localhost:1/member", opened);
            Assert.Contains("http://localhost:1/command-center", opened);
            SpinWait.SpinUntil(() => app.St.LastRulesVersion == "3", 5000);
            Assert.Equal("3", app.St.LastRulesVersion);
            app.PairForm?.Close();
            Assert.NotNull(app.VoiceForm); // "Voice" was clicked above
            app.VoiceForm!.Close();
        });
    }

    [Fact]
    public void Menu_has_Voice_and_it_opens_one_window()
    {
        WithApp((app, _) =>
        {
            Assert.Contains(app.Menu.Items.OfType<ToolStripMenuItem>(), i => i.Text == "Discover logs");
            app.ShowVoice();
            var f = app.VoiceForm;
            Assert.NotNull(f);
            Assert.False(f!.TopMost);
            app.ShowVoice();
            Assert.Same(f, app.VoiceForm);
            f.Close();
            Assert.Null(app.VoiceForm);
        });
    }

    [Fact]
    public void Reread_drops_sit_lines_and_notes_start_and_finish()
    {
        WithApp((app, dir) =>
        {
            var log = Path.Combine(dir, "console.log");
            File.WriteAllText(log, "");
            double t = 1000;
            var posts = new List<JsonNode?>();
            app.Clock = () => t;
            app.Detect = _ => (42, log);
            app.PostFn = (m, u, tok, body) => { posts.Add(body); return (200, null, null); };
            app.Beat = (h, u, tok, ver, st, gmod) => true;
            app.Tick();
            File.AppendAllText(log, "KILL a\n PO_SIT_TAKEN \nKILL b\n");
            app.Rereader.Start();
            t += 3; app.Tick(); // reset + first chunk queued
            t += 3; app.Tick(); // flush
            t += 3; app.Tick(); // caught up
            var sent = string.Join("|", posts.Where(p => p != null).Select(p => p!.ToJsonString()));
            Assert.Contains("KILL a", sent);
            Assert.DoesNotContain("PO_SIT_TAKEN", sent);
            var feed = app.Feed.GetSnapshot();
            Assert.Contains("Other — Re-read started", feed);
            Assert.Contains("Other — Re-read finished: 3 lines", feed);
        });
    }

    [Fact]
    public void Bad_api_base_puts_app_in_error_state()
    {
        var dir = Path.Combine(Path.GetTempPath(), "ptray-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(dir);
        File.WriteAllText(Path.Combine(dir, "config.json"), "{\"token\":\"t\",\"api_base\":\"http://evil.test\"}");
        var run = "PhoenixTrayTest_" + Guid.NewGuid().ToString("N");
        Sta(() =>
        {
            var app = new TrayApp(dir, run, startWorker: false);
            try { Assert.NotNull(app.CfgError); Assert.Equal("error", app.State); Assert.True(File.Exists(Path.Combine(dir, "crash.log"))); }
            finally { if (app.AutostartOn()) app.ToggleAutostart(); app.Quit(); }
        });
    }

    [Fact]
    public void Autostart_registry_entry_created_and_removed()
    {
        WithApp((app, _) =>
        {
            Assert.True(app.AutostartOn()); // first run enables it
            app.ToggleAutostart();
            Assert.False(app.AutostartOn());
            app.ToggleAutostart();
            Assert.True(app.AutostartOn());
        });
    }
}

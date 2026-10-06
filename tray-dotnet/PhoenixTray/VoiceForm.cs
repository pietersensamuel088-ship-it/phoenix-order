namespace PhoenixTray;

/// <summary>Modeless live list of what the server parsed. Caller uses Show(), never ShowDialog().</summary>
public class VoiceForm : Form
{
    public readonly ComboBox Filter = new() { Dock = DockStyle.Top, DropDownStyle = ComboBoxStyle.DropDownList, FlatStyle = FlatStyle.Flat };
    public readonly ListBox List = new() { Dock = DockStyle.Fill, BorderStyle = BorderStyle.None, SelectionMode = SelectionMode.None, HorizontalScrollbar = true };
    readonly VoiceFeed feed;

    public VoiceForm(VoiceFeed feed)
    {
        this.feed = feed;
        var bg = Color.FromArgb(20, 14, 10);
        var fg = Color.FromArgb(235, 225, 215);
        Text = "Phoenix Tray - Discover logs";
        BackColor = bg; ForeColor = fg;
        ClientSize = new Size(420, 360);
        StartPosition = FormStartPosition.Manual;
        var wa = Screen.PrimaryScreen?.WorkingArea ?? new Rectangle(0, 0, 1024, 768);
        Location = new Point(wa.Right - Width, wa.Bottom - Height);
        ShowInTaskbar = true;
        TopMost = false;

        Filter.BackColor = bg; Filter.ForeColor = Color.FromArgb(255, 106, 0);
        Filter.Items.Add("All");
        Filter.Items.AddRange(VoiceFeed.Categories);
        Filter.SelectedIndex = 0;
        Filter.SelectedIndexChanged += (_, _) => Redraw();
        List.BackColor = bg; List.ForeColor = fg;
        List.Font = new Font(FontFamily.GenericMonospace, 9);
        Controls.Add(List); // fill first so the top-docked filter sits above it
        Controls.Add(Filter);

        Shown += (_, _) => { feed.Changed += OnChanged; Redraw(); };
        FormClosed += (_, _) => feed.Changed -= OnChanged;
    }

    void OnChanged()
    {
        try { if (IsHandleCreated && !IsDisposed) BeginInvoke(new Action(Redraw)); }
        catch (InvalidOperationException) { } // closing
    }

    void Redraw()
    {
        var cat = Filter.SelectedIndex > 0 ? (string)Filter.SelectedItem! : null;
        List.BeginUpdate();
        List.Items.Clear();
        List.Items.AddRange(feed.GetSnapshot(cat).Cast<object>().ToArray());
        List.EndUpdate();
    }
}

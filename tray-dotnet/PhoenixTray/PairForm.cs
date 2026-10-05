using System.Diagnostics;

namespace PhoenixTray;

/// <summary>Modeless, topmost pairing dialog. Caller uses Show(), never ShowDialog().</summary>
public class PairForm : Form
{
    public readonly TextBox TokenBox = new() { Width = 360, Location = new Point(14, 218) };
    readonly string baseUrl;
    readonly Action<string> onToken;

    public PairForm(string baseUrl, Action<string> onToken)
    {
        this.baseUrl = baseUrl; this.onToken = onToken;
        // wording copied from tray/phoenix_tray/main.py _pair_dialog
        Text = "Phoenix Tray - Pair Token";
        TopMost = true;
        ClientSize = new Size(400, 300);
        FormBorderStyle = FormBorderStyle.FixedDialog;
        MaximizeBox = MinimizeBox = false;
        StartPosition = FormStartPosition.CenterScreen;

        var ember = Color.FromArgb(255, 106, 0);
        var open = new Button { Text = "Open pairing page →", Location = new Point(14, 140), Size = new Size(170, 28), BackColor = ember, ForeColor = Color.White, FlatStyle = FlatStyle.Flat };
        open.Click += (_, _) => OpenPairingPage();
        var ok = new Button { Text = "OK", Location = new Point(14, 255), Size = new Size(80, 28), BackColor = ember, ForeColor = Color.White, FlatStyle = FlatStyle.Flat };
        ok.Click += (_, _) => Submit();
        var cancel = new Button { Text = "Cancel", Location = new Point(104, 255), Size = new Size(80, 28) };
        cancel.Click += (_, _) => Close();
        AcceptButton = ok; CancelButton = cancel;

        Controls.AddRange(new Control[]
        {
            new Label { Text = "How to get your pairing token:", Font = new Font(Font, FontStyle.Bold), Location = new Point(14, 12), AutoSize = true },
            new Label
            {
                Text = "1. Open the Phoenix Order Member panel\n2. Go to Game Alerts page\n3. Find 'Tray app token' card\n" +
                       "4. Click 'Generate token'\n5. Copy the token\n6. Paste it below",
                Location = new Point(14, 36), Size = new Size(370, 100),
            },
            open,
            new Label { Text = "Paste token here:", Location = new Point(14, 196), AutoSize = true },
            TokenBox, ok, cancel,
        });
    }

    public void OpenPairingPage() =>
        Process.Start(new ProcessStartInfo(baseUrl + "/member/alerts") { UseShellExecute = true });

    /// <summary>Blank token = nothing to save; the backend rejects bad ones on first send.</summary>
    public void Submit()
    {
        var t = TokenBox.Text.Trim();
        if (t.Length > 0) onToken(t);
        Close();
    }
}

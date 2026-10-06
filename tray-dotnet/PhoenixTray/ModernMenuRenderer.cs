using System.Drawing.Drawing2D;
using System.Runtime.InteropServices;

namespace PhoenixTray;

/// <summary>Dark, ember-highlight menu look with rounded items; rounded window corners on Windows 11.</summary>
public class ModernMenuRenderer : ToolStripProfessionalRenderer
{
    static readonly Color Bg = Color.FromArgb(28, 24, 22), Hover = Color.FromArgb(255, 103, 46), Border = Color.FromArgb(64, 56, 52), Text = Color.FromArgb(240, 232, 226);

    [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int val, int size);

    public ModernMenuRenderer() : base(new Colors()) { RoundedEdges = false; }

    /// <summary>Style a menu: font, renderer, and (Win11+) rounded window corners.</summary>
    public static void Apply(ContextMenuStrip m)
    {
        m.Renderer = new ModernMenuRenderer();
        m.Font = new Font(FontFamily.Families.Any(f => f.Name == "Segoe UI Variable Text") ? "Segoe UI Variable Text" : "Segoe UI", 9.5f);
        m.ShowImageMargin = false;
        m.Padding = new Padding(4);
        m.HandleCreated += (_, _) =>
        {
            if (!OperatingSystem.IsWindowsVersionAtLeast(10, 0, 22000)) return; // corner preference needs Windows 11
            int round = 2; // DWMWCP_ROUND
            DwmSetWindowAttribute(m.Handle, 33, ref round, sizeof(int)); // DWMWA_WINDOW_CORNER_PREFERENCE
        };
    }

    class Colors : ProfessionalColorTable
    {
        public override Color ToolStripDropDownBackground => Bg;
        public override Color ImageMarginGradientBegin => Bg;
        public override Color ImageMarginGradientMiddle => Bg;
        public override Color ImageMarginGradientEnd => Bg;
        public override Color MenuBorder => Border;
        public override Color MenuItemBorder => Hover;
        public override Color MenuItemSelected => Hover;
        public override Color SeparatorDark => Border;
        public override Color SeparatorLight => Border;
    }

    protected override void OnRenderToolStripBackground(ToolStripRenderEventArgs e) => e.Graphics.Clear(Bg);

    protected override void OnRenderToolStripBorder(ToolStripRenderEventArgs e)
    {
        using var p = new Pen(Border);
        e.Graphics.DrawRectangle(p, 0, 0, e.ToolStrip.Width - 1, e.ToolStrip.Height - 1);
    }

    protected override void OnRenderMenuItemBackground(ToolStripItemRenderEventArgs e)
    {
        if (!e.Item.Enabled) return;

        var isChecked = (e.Item as ToolStripMenuItem)?.Checked ?? false;
        if (!e.Item.Selected && !isChecked) return;

        e.Graphics.SmoothingMode = SmoothingMode.AntiAlias;
        var r = new Rectangle(2, 0, e.Item.Width - 4, e.Item.Height - 1);
        using var path = new GraphicsPath();
        const int d = 8; // corner diameter
        path.AddArc(r.X, r.Y, d, d, 180, 90); path.AddArc(r.Right - d, r.Y, d, d, 270, 90);
        path.AddArc(r.Right - d, r.Bottom - d, d, d, 0, 90); path.AddArc(r.X, r.Bottom - d, d, d, 90, 90);
        path.CloseFigure();

        if (e.Item.Selected && isChecked)
        {
            // Checked + hovered: orange outline only (rounded 1.5px border)
            using var p = new Pen(Hover, 1.5f);
            e.Graphics.DrawPath(p, path);
        }
        else if (e.Item.Selected)
        {
            // Not checked + hovered: filled orange (existing behavior)
            using var b = new SolidBrush(Hover);
            e.Graphics.FillPath(b, path);
        }
        else if (isChecked)
        {
            // Checked but not hovered: subtle orange-tinted background
            using var b = new SolidBrush(Color.FromArgb(40, 255, 103, 46));
            e.Graphics.FillPath(b, path);
        }
    }

    protected override void OnRenderItemText(ToolStripItemTextRenderEventArgs e)
    {
        var isChecked = (e.Item as ToolStripMenuItem)?.Checked ?? false;

        if (isChecked && e.Item.Enabled)
        {
            e.TextColor = Hover; // orange for checked items
        }
        else if (e.Item.Enabled)
        {
            e.TextColor = Text;
        }
        else
        {
            e.TextColor = Color.FromArgb(150, 140, 134);
        }

        base.OnRenderItemText(e);
    }

    protected override void OnRenderItemCheck(ToolStripItemImageRenderEventArgs e)
    {
        var isChecked = (e.Item as ToolStripMenuItem)?.Checked ?? false;
        var checkColor = isChecked ? Hover : Text; // orange if checked, light otherwise

        using var p = new Pen(checkColor, 2);
        var r = e.ImageRectangle;
        e.Graphics.SmoothingMode = SmoothingMode.AntiAlias;
        e.Graphics.DrawLines(p, new[] { new Point(r.X + 3, r.Y + r.Height / 2), new Point(r.X + r.Width / 2 - 1, r.Bottom - 4), new Point(r.Right - 3, r.Y + 4) });
    }

    protected override void OnRenderSeparator(ToolStripSeparatorRenderEventArgs e)
    {
        using var p = new Pen(Border);
        int y = e.Item.Height / 2;
        e.Graphics.DrawLine(p, 8, y, e.Item.Width - 8, y);
    }
}

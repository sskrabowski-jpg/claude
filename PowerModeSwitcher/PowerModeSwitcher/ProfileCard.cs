using System.Drawing;
using System.Windows.Forms;

namespace PowerModeSwitcher;

/// <summary>A selectable "settings card" (Windows 11 style) showing a profile's title and description.</summary>
public sealed class ProfileCard : Control
{
    public event EventHandler? Selected;

    public string Title { get; }
    public string Description { get; }

    private bool _isSelected;

    public bool IsSelected
    {
        get => _isSelected;
        set
        {
            if (_isSelected == value)
                return;
            _isSelected = value;
            Invalidate();
        }
    }

    public ProfileCard(string title, string description)
    {
        Title = title;
        Description = description;
        SetStyle(
            ControlStyles.UserPaint | ControlStyles.OptimizedDoubleBuffer |
            ControlStyles.AllPaintingInWmPaint | ControlStyles.ResizeRedraw | ControlStyles.Selectable,
            true);
        Cursor = Cursors.Hand;
        Height = 76;
    }

    protected override void OnClick(EventArgs e)
    {
        base.OnClick(e);
        Selected?.Invoke(this, EventArgs.Empty);
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        var g = e.Graphics;
        g.SmoothingMode = System.Drawing.Drawing2D.SmoothingMode.AntiAlias;
        g.TextRenderingHint = System.Drawing.Text.TextRenderingHint.ClearTypeGridFit;

        var rect = new Rectangle(0, 0, Width - 1, Height - 1);
        using var path = UiHelpers.RoundedRect(rect, 10);

        Color bg = _isSelected ? BlendWithAccent(Theme.CardBackground, 0.14f) : Theme.CardBackground;
        Color border = _isSelected ? Theme.Accent : Theme.CardBorder;

        using (var bgBrush = new SolidBrush(bg))
            g.FillPath(bgBrush, path);
        using (var pen = new Pen(border, _isSelected ? 2f : 1f))
            g.DrawPath(pen, path);

        using var titleFont = Theme.DisplayFont(10.5f, FontStyle.Bold);
        using var descFont = Theme.DisplayFont(9f);
        using var titleBrush = new SolidBrush(Theme.TextPrimary);
        using var descBrush = new SolidBrush(Theme.TextSecondary);

        g.DrawString(Title, titleFont, titleBrush, new PointF(16, 10));

        var descRect = new RectangleF(16, 32, Width - 60, Height - 40);
        g.DrawString(Description, descFont, descBrush, descRect);

        if (_isSelected)
        {
            using var dotBrush = new SolidBrush(Theme.Accent);
            const int r = 7;
            g.FillEllipse(dotBrush, Width - 28, Height / 2 - r, r * 2, r * 2);
        }
    }

    private static Color BlendWithAccent(Color baseColor, float amount)
    {
        Color a = Theme.Accent;
        int r = (int)(baseColor.R * (1 - amount) + a.R * amount);
        int g = (int)(baseColor.G * (1 - amount) + a.G * amount);
        int b = (int)(baseColor.B * (1 - amount) + a.B * amount);
        return Color.FromArgb(r, g, b);
    }
}

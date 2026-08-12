using System.Drawing;
using System.Windows.Forms;

namespace PowerModeSwitcher;

/// <summary>A small Windows-11-style pill toggle, since WinForms has no built-in one.</summary>
public sealed class ToggleSwitch : Control
{
    public event EventHandler? CheckedChanged;

    private bool _checked;

    public bool Checked
    {
        get => _checked;
        set
        {
            if (_checked == value)
                return;
            _checked = value;
            Invalidate();
            CheckedChanged?.Invoke(this, EventArgs.Empty);
        }
    }

    public ToggleSwitch()
    {
        SetStyle(
            ControlStyles.UserPaint | ControlStyles.OptimizedDoubleBuffer |
            ControlStyles.AllPaintingInWmPaint | ControlStyles.ResizeRedraw,
            true);
        Size = new Size(44, 22);
        Cursor = Cursors.Hand;
    }

    protected override void OnClick(EventArgs e)
    {
        base.OnClick(e);
        Checked = !Checked;
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        var g = e.Graphics;
        g.SmoothingMode = System.Drawing.Drawing2D.SmoothingMode.AntiAlias;

        var trackRect = new Rectangle(0, 0, Width - 1, Height - 1);
        Color trackColor = _checked
            ? Theme.Accent
            : (Theme.IsDark ? Color.FromArgb(90, 90, 90) : Color.FromArgb(200, 200, 200));

        using (var path = UiHelpers.RoundedRect(trackRect, Height / 2))
        using (var trackBrush = new SolidBrush(trackColor))
        {
            g.FillPath(trackBrush, path);
        }

        int knobDiameter = Height - 6;
        int knobX = _checked ? Width - knobDiameter - 3 : 3;
        var knobRect = new Rectangle(knobX, 3, knobDiameter, knobDiameter);
        using var knobBrush = new SolidBrush(Color.White);
        g.FillEllipse(knobBrush, knobRect);
    }
}

using System.Drawing;
using System.Windows.Forms;

namespace PowerModeSwitcher;

public sealed class SettingsForm : Form
{
    private readonly PowerModeController _controller;
    private readonly Label _statusLabel;
    private readonly ProfileCard _meetingCard;
    private readonly ProfileCard _workplaceCard;
    private readonly ToggleSwitch _autoStartToggle;
    private bool _allowClose;

    public SettingsForm(PowerModeController controller)
    {
        _controller = controller;

        Text = "PowerModeSwitcher";
        FormBorderStyle = FormBorderStyle.FixedSingle;
        MaximizeBox = false;
        MinimizeBox = true;
        ShowInTaskbar = true;
        ClientSize = new Size(360, 470);
        Icon = AppIcon.Current;
        BackColor = Theme.WindowBackground;
        Font = Theme.DisplayFont(9f);

        var header = new Label
        {
            Text = "PowerModeSwitcher",
            Font = Theme.DisplayFont(14f, FontStyle.Bold),
            ForeColor = Theme.TextPrimary,
            AutoSize = true,
            Location = new Point(20, 20),
        };

        _statusLabel = new Label
        {
            Font = Theme.DisplayFont(9f),
            ForeColor = Theme.TextSecondary,
            AutoSize = true,
            Location = new Point(20, 48),
        };

        var sectionLabel = new Label
        {
            Text = "ПРОФИЛЬ",
            Font = Theme.DisplayFont(8f, FontStyle.Bold),
            ForeColor = Theme.TextSecondary,
            AutoSize = true,
            Location = new Point(20, 86),
        };

        _meetingCard = new ProfileCard(
            "Планёрка",
            "Крышка закрыта — всегда сон.\nМонитор подключён — экран не гаснет.")
        {
            Location = new Point(20, 108),
            Width = 320,
        };
        _meetingCard.Selected += (_, _) => SwitchProfileSafe(PowerProfile.Meeting);

        _workplaceCard = new ProfileCard(
            "Рабочее место",
            "Монитор подключён — крышка закрыта, но не спит.\nМонитор отключён — крышка закрыта, уходит в сон.")
        {
            Location = new Point(20, 192),
            Width = 320,
        };
        _workplaceCard.Selected += (_, _) => SwitchProfileSafe(PowerProfile.Workplace);

        var separator = new Panel
        {
            Location = new Point(20, 282),
            Size = new Size(320, 1),
            BackColor = Theme.CardBorder,
        };

        var autoStartLabel = new Label
        {
            Text = "Запускать при входе в Windows",
            Font = Theme.DisplayFont(9.5f),
            ForeColor = Theme.TextPrimary,
            AutoSize = true,
            Location = new Point(20, 302),
        };

        _autoStartToggle = new ToggleSwitch
        {
            Location = new Point(298, 298),
        };
        _autoStartToggle.CheckedChanged += (_, _) => _controller.SetAutoStart(_autoStartToggle.Checked);

        var hint = new Label
        {
            Text = "Окно можно закрыть — программа останется работать в трее.",
            Font = Theme.DisplayFont(8.5f),
            ForeColor = Theme.TextSecondary,
            AutoSize = false,
            Size = new Size(320, 40),
            Location = new Point(20, 340),
        };

        Controls.Add(header);
        Controls.Add(_statusLabel);
        Controls.Add(sectionLabel);
        Controls.Add(_meetingCard);
        Controls.Add(_workplaceCard);
        Controls.Add(separator);
        Controls.Add(autoStartLabel);
        Controls.Add(_autoStartToggle);
        Controls.Add(hint);

        _controller.Changed += OnControllerChanged;
        FormClosing += OnFormClosing;

        RefreshVisuals();

        var workingArea = Screen.PrimaryScreen!.WorkingArea;
        Location = new Point(workingArea.Right - ClientSize.Width - 24, workingArea.Bottom - ClientSize.Height - 24);
    }

    protected override void OnHandleCreated(EventArgs e)
    {
        base.OnHandleCreated(e);
        DwmHelper.ApplyDarkTitleBar(Handle, Theme.IsDark);
        DwmHelper.PreferRoundedCorners(Handle);
    }

    /// <summary>Called before the real application exit so the window actually closes instead of hiding.</summary>
    public void AllowClose() => _allowClose = true;

    private void OnFormClosing(object? sender, FormClosingEventArgs e)
    {
        if (_allowClose || e.CloseReason != CloseReason.UserClosing)
            return;

        e.Cancel = true;
        Hide();
    }

    private void OnControllerChanged(object? sender, EventArgs e)
    {
        if (IsDisposed)
            return;

        if (InvokeRequired)
        {
            BeginInvoke(new MethodInvoker(RefreshVisuals));
            return;
        }

        RefreshVisuals();
    }

    private void SwitchProfileSafe(PowerProfile profile)
    {
        try
        {
            _controller.SwitchProfile(profile);
        }
        catch (Exception ex)
        {
            MessageBox.Show(this, ex.Message, "Не удалось применить настройки", MessageBoxButtons.OK, MessageBoxIcon.Error);
        }
    }

    private void RefreshVisuals()
    {
        bool monitor = _controller.ExternalMonitorConnected;
        _statusLabel.Text = $"Внешний монитор: {(monitor ? "подключён" : "не подключён")}";

        _meetingCard.IsSelected = _controller.CurrentProfile == PowerProfile.Meeting;
        _workplaceCard.IsSelected = _controller.CurrentProfile == PowerProfile.Workplace;

        _autoStartToggle.Checked = _controller.AutoStartEnabled;
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing)
            _controller.Changed -= OnControllerChanged;

        base.Dispose(disposing);
    }
}

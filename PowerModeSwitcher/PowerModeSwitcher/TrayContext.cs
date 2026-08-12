using Microsoft.Win32;
using System.Windows.Forms;

namespace PowerModeSwitcher;

public sealed class TrayContext : ApplicationContext
{
    private readonly NotifyIcon _trayIcon;
    private readonly PowerModeController _controller;
    private readonly ToolStripMenuItem _meetingItem;
    private readonly ToolStripMenuItem _workplaceItem;
    private readonly ToolStripMenuItem _autoStartItem;
    private SettingsForm? _settingsForm;

    public TrayContext()
    {
        _controller = new PowerModeController();

        var openItem = new ToolStripMenuItem("Открыть окно", null, (_, _) => ShowSettingsWindow());
        _meetingItem = new ToolStripMenuItem("Планёрка", null, (_, _) => SwitchProfileSafe(PowerProfile.Meeting));
        _workplaceItem = new ToolStripMenuItem("Рабочее место", null, (_, _) => SwitchProfileSafe(PowerProfile.Workplace));

        _autoStartItem = new ToolStripMenuItem("Запускать при входе в Windows") { CheckOnClick = true };
        _autoStartItem.Checked = _controller.AutoStartEnabled;
        _autoStartItem.Click += (_, _) => _controller.SetAutoStart(_autoStartItem.Checked);

        var exitItem = new ToolStripMenuItem("Выход", null, (_, _) => ExitApplication());

        var menu = new ContextMenuStrip();
        menu.Items.Add(openItem);
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add(_meetingItem);
        menu.Items.Add(_workplaceItem);
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add(_autoStartItem);
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add(exitItem);

        _trayIcon = new NotifyIcon
        {
            Icon = AppIcon.Current,
            ContextMenuStrip = menu,
            Visible = true,
        };
        _trayIcon.MouseClick += (_, e) =>
        {
            if (e.Button == MouseButtons.Left)
                ShowSettingsWindow();
        };

        _controller.Changed += (_, _) => UpdateTrayVisuals();

        SystemEvents.DisplaySettingsChanged += OnDisplaySettingsChanged;

        try
        {
            _controller.Initialize();
        }
        catch (Exception ex)
        {
            ShowError("Не удалось применить настройки электропитания при запуске", ex);
        }

        UpdateTrayVisuals();
    }

    private void OnDisplaySettingsChanged(object? sender, EventArgs e)
    {
        try
        {
            _controller.Refresh();
        }
        catch (Exception ex)
        {
            ShowError("Не удалось обновить настройки электропитания", ex);
        }
    }

    private void SwitchProfileSafe(PowerProfile profile)
    {
        try
        {
            _controller.SwitchProfile(profile);
            _trayIcon.ShowBalloonTip(
                1500,
                "Режим питания",
                profile == PowerProfile.Meeting ? "Планёрка" : "Рабочее место",
                ToolTipIcon.Info);
        }
        catch (Exception ex)
        {
            ShowError("Не удалось применить настройки электропитания", ex);
        }
    }

    private void UpdateTrayVisuals()
    {
        _meetingItem.Checked = _controller.CurrentProfile == PowerProfile.Meeting;
        _workplaceItem.Checked = _controller.CurrentProfile == PowerProfile.Workplace;

        bool monitor = _controller.ExternalMonitorConnected;
        _trayIcon.Text = $"PowerModeSwitcher — монитор: {(monitor ? "подключён" : "нет")}";
    }

    private void ShowSettingsWindow()
    {
        if (_settingsForm is { IsDisposed: false })
        {
            _settingsForm.Show();
            _settingsForm.WindowState = FormWindowState.Normal;
            _settingsForm.Activate();
            return;
        }

        _settingsForm = new SettingsForm(_controller);
        _settingsForm.Show();
    }

    private void ExitApplication()
    {
        _settingsForm?.AllowClose();
        _settingsForm?.Close();
        ExitThread();
    }

    private void ShowError(string title, Exception ex)
    {
        _trayIcon.ShowBalloonTip(4000, title, ex.Message, ToolTipIcon.Error);
    }

    protected override void ExitThreadCore()
    {
        SystemEvents.DisplaySettingsChanged -= OnDisplaySettingsChanged;
        _trayIcon.Visible = false;
        _trayIcon.Dispose();
        base.ExitThreadCore();
    }
}

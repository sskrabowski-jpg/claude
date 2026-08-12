using Microsoft.Win32;
using System.Windows.Forms;

namespace PowerModeSwitcher;

public sealed class TrayContext : ApplicationContext
{
    private readonly NotifyIcon _trayIcon;
    private readonly ToolStripMenuItem _meetingItem;
    private readonly ToolStripMenuItem _workplaceItem;
    private readonly ToolStripMenuItem _autoStartItem;
    private readonly AppSettings _settings;

    public TrayContext()
    {
        _settings = AppSettings.Load();

        _meetingItem = new ToolStripMenuItem("Планёрка", null, (_, _) => SwitchProfile(PowerProfile.Meeting));
        _workplaceItem = new ToolStripMenuItem("Рабочее место", null, (_, _) => SwitchProfile(PowerProfile.Workplace));

        _autoStartItem = new ToolStripMenuItem("Запускать при входе в Windows") { CheckOnClick = true };
        _autoStartItem.Checked = AutoStart.IsEnabled();
        _autoStartItem.Click += (_, _) => AutoStart.SetEnabled(_autoStartItem.Checked);

        var exitItem = new ToolStripMenuItem("Выход", null, (_, _) => ExitThread());

        var menu = new ContextMenuStrip();
        menu.Items.Add(_meetingItem);
        menu.Items.Add(_workplaceItem);
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add(_autoStartItem);
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add(exitItem);

        _trayIcon = new NotifyIcon
        {
            Icon = System.Drawing.SystemIcons.Application,
            ContextMenuStrip = menu,
            Visible = true,
        };

        UpdateMenuChecks();

        SystemEvents.DisplaySettingsChanged += OnDisplaySettingsChanged;

        try
        {
            CaptureVideoIdleBaselineIfNeeded();
            ApplyCurrentProfile();
        }
        catch (Exception ex)
        {
            ShowError("Не удалось применить настройки электропитания при запуске", ex);
        }
    }

    private void CaptureVideoIdleBaselineIfNeeded()
    {
        if (_settings.BaselineVideoIdleAcSeconds.HasValue && _settings.BaselineVideoIdleDcSeconds.HasValue)
            return;

        _settings.BaselineVideoIdleAcSeconds = PowerScheme.ReadVideoIdleAcSeconds();
        _settings.BaselineVideoIdleDcSeconds = PowerScheme.ReadVideoIdleDcSeconds();
        _settings.Save();
    }

    private static bool ExternalMonitorConnected => Screen.AllScreens.Length > 1;

    private void OnDisplaySettingsChanged(object? sender, EventArgs e)
    {
        try
        {
            ApplyCurrentProfile();
        }
        catch (Exception ex)
        {
            ShowError("Не удалось обновить настройки электропитания", ex);
        }
    }

    private void SwitchProfile(PowerProfile profile)
    {
        if (_settings.Profile == profile)
            return;

        _settings.Profile = profile;
        _settings.Save();
        UpdateMenuChecks();

        try
        {
            ApplyCurrentProfile();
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

    private void UpdateMenuChecks()
    {
        _meetingItem.Checked = _settings.Profile == PowerProfile.Meeting;
        _workplaceItem.Checked = _settings.Profile == PowerProfile.Workplace;
    }

    private void ApplyCurrentProfile()
    {
        bool externalMonitor = ExternalMonitorConnected;

        if (_settings.Profile == PowerProfile.Meeting)
        {
            // Lid closed always sends the laptop to sleep in this profile.
            PowerScheme.SetLidAction(LidAction.Sleep, LidAction.Sleep);

            if (externalMonitor)
                PowerScheme.SetVideoIdleSeconds(0, 0); // never blank the screen while presenting
            else
                RestoreVideoIdleBaseline();
        }
        else // Workplace
        {
            RestoreVideoIdleBaseline();

            var lidAction = externalMonitor ? LidAction.DoNothing : LidAction.Sleep;
            PowerScheme.SetLidAction(lidAction, lidAction);
        }

        PowerScheme.ApplyActiveScheme();
        _trayIcon.Text = TrayText(externalMonitor);
    }

    private void RestoreVideoIdleBaseline()
    {
        uint ac = _settings.BaselineVideoIdleAcSeconds ?? 600;
        uint dc = _settings.BaselineVideoIdleDcSeconds ?? 300;
        PowerScheme.SetVideoIdleSeconds(ac, dc);
    }

    private static string TrayText(bool externalMonitor)
    {
        string text = $"PowerModeSwitcher — монитор: {(externalMonitor ? "подключён" : "нет")}";
        // NotifyIcon.Text is capped at 127 chars on modern Windows; this is always short.
        return text;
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

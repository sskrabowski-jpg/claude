using System.Windows.Forms;

namespace PowerModeSwitcher;

/// <summary>
/// Owns the profile/settings state and talks to PowerScheme. UI classes (tray menu,
/// settings window) subscribe to <see cref="Changed"/> instead of touching Windows
/// power APIs directly, so both surfaces stay in sync automatically.
/// </summary>
public sealed class PowerModeController
{
    private readonly AppSettings _settings;

    public event EventHandler? Changed;

    public PowerModeController()
    {
        _settings = AppSettings.Load();
    }

    public PowerProfile CurrentProfile => _settings.Profile;

    public bool ExternalMonitorConnected => Screen.AllScreens.Length > 1;

    public bool AutoStartEnabled => AutoStart.IsEnabled();

    public void Initialize()
    {
        CaptureVideoIdleBaselineIfNeeded();
        Apply();
    }

    public void SwitchProfile(PowerProfile profile)
    {
        if (_settings.Profile == profile)
            return;

        _settings.Profile = profile;
        _settings.Save();
        Apply();
    }

    /// <summary>Re-evaluates monitor state and re-applies the current profile (call on display changes).</summary>
    public void Refresh() => Apply();

    public void SetAutoStart(bool enabled)
    {
        AutoStart.SetEnabled(enabled);
        Changed?.Invoke(this, EventArgs.Empty);
    }

    private void CaptureVideoIdleBaselineIfNeeded()
    {
        if (_settings.BaselineVideoIdleAcSeconds.HasValue && _settings.BaselineVideoIdleDcSeconds.HasValue)
            return;

        _settings.BaselineVideoIdleAcSeconds = PowerScheme.ReadVideoIdleAcSeconds();
        _settings.BaselineVideoIdleDcSeconds = PowerScheme.ReadVideoIdleDcSeconds();
        _settings.Save();
    }

    private void Apply()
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
        Changed?.Invoke(this, EventArgs.Empty);
    }

    private void RestoreVideoIdleBaseline()
    {
        uint ac = _settings.BaselineVideoIdleAcSeconds ?? 600;
        uint dc = _settings.BaselineVideoIdleDcSeconds ?? 300;
        PowerScheme.SetVideoIdleSeconds(ac, dc);
    }
}

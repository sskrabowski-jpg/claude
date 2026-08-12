using System.Runtime.InteropServices;

namespace PowerModeSwitcher;

public enum LidAction : uint
{
    DoNothing = 0,
    Sleep = 1,
    Hibernate = 2,
    ShutDown = 3,
}

/// <summary>
/// Thin wrapper over powrprof.dll. We call the native power-policy API directly
/// (instead of shelling out to powercfg.exe) so behavior does not depend on the
/// Windows display language and there is no text output to parse.
/// </summary>
public static class PowerScheme
{
    // GUID_SYSTEM_BUTTON_SUBGROUP
    private static readonly Guid SubButtons = new("4f971e89-eebd-4455-a8de-9e59040e7347");
    // GUID_LIDCLOSE_ACTION
    private static readonly Guid LidCloseActionSetting = new("5ca83367-6e45-459f-a27b-476b1d01c936");
    // GUID_VIDEO_SUBGROUP
    private static readonly Guid SubVideo = new("7516b95f-f776-4464-8c53-06167f40cc99");
    // GUID_VIDEO_POWERDOWN_TIMEOUT ("Turn off display after")
    private static readonly Guid VideoIdleSetting = new("3c0bc021-c8a8-4e07-a973-6b14cbcb2b7e");

    [DllImport("powrprof.dll")]
    private static extern uint PowerGetActiveScheme(IntPtr userRootPowerKey, out IntPtr activePolicyGuid);

    [DllImport("powrprof.dll")]
    private static extern uint PowerSetActiveScheme(IntPtr userRootPowerKey, ref Guid schemeGuid);

    [DllImport("powrprof.dll")]
    private static extern uint PowerReadACValueIndex(IntPtr rootPowerKey, ref Guid schemeGuid, ref Guid subGroupGuid, ref Guid settingGuid, out uint value);

    [DllImport("powrprof.dll")]
    private static extern uint PowerReadDCValueIndex(IntPtr rootPowerKey, ref Guid schemeGuid, ref Guid subGroupGuid, ref Guid settingGuid, out uint value);

    [DllImport("powrprof.dll")]
    private static extern uint PowerWriteACValueIndex(IntPtr rootPowerKey, ref Guid schemeGuid, ref Guid subGroupGuid, ref Guid settingGuid, uint acValueIndex);

    [DllImport("powrprof.dll")]
    private static extern uint PowerWriteDCValueIndex(IntPtr rootPowerKey, ref Guid schemeGuid, ref Guid subGroupGuid, ref Guid settingGuid, uint dcValueIndex);

    [DllImport("kernel32.dll")]
    private static extern IntPtr LocalFree(IntPtr hMem);

    private static void ThrowIfError(uint win32Error, string what)
    {
        if (win32Error != 0)
            throw new InvalidOperationException($"{what} failed (Win32 error {win32Error}).");
    }

    public static Guid GetActiveSchemeGuid()
    {
        uint result = PowerGetActiveScheme(IntPtr.Zero, out IntPtr ptr);
        ThrowIfError(result, "PowerGetActiveScheme");
        try
        {
            return Marshal.PtrToStructure<Guid>(ptr);
        }
        finally
        {
            LocalFree(ptr);
        }
    }

    /// <summary>Re-applies the active scheme so changed values take effect immediately (like "powercfg /setactive").</summary>
    public static void ApplyActiveScheme()
    {
        var scheme = GetActiveSchemeGuid();
        ThrowIfError(PowerSetActiveScheme(IntPtr.Zero, ref scheme), "PowerSetActiveScheme");
    }

    public static void SetLidAction(LidAction onAc, LidAction onDc)
    {
        var scheme = GetActiveSchemeGuid();
        var sub = SubButtons;
        var setting = LidCloseActionSetting;
        ThrowIfError(PowerWriteACValueIndex(IntPtr.Zero, ref scheme, ref sub, ref setting, (uint)onAc), "PowerWriteACValueIndex(LidAction)");
        ThrowIfError(PowerWriteDCValueIndex(IntPtr.Zero, ref scheme, ref sub, ref setting, (uint)onDc), "PowerWriteDCValueIndex(LidAction)");
    }

    public static uint ReadVideoIdleAcSeconds()
    {
        var scheme = GetActiveSchemeGuid();
        var sub = SubVideo;
        var setting = VideoIdleSetting;
        ThrowIfError(PowerReadACValueIndex(IntPtr.Zero, ref scheme, ref sub, ref setting, out uint value), "PowerReadACValueIndex(VideoIdle)");
        return value;
    }

    public static uint ReadVideoIdleDcSeconds()
    {
        var scheme = GetActiveSchemeGuid();
        var sub = SubVideo;
        var setting = VideoIdleSetting;
        ThrowIfError(PowerReadDCValueIndex(IntPtr.Zero, ref scheme, ref sub, ref setting, out uint value), "PowerReadDCValueIndex(VideoIdle)");
        return value;
    }

    /// <summary>0 seconds means "never turn off the display".</summary>
    public static void SetVideoIdleSeconds(uint onAcSeconds, uint onDcSeconds)
    {
        var scheme = GetActiveSchemeGuid();
        var sub = SubVideo;
        var setting = VideoIdleSetting;
        ThrowIfError(PowerWriteACValueIndex(IntPtr.Zero, ref scheme, ref sub, ref setting, onAcSeconds), "PowerWriteACValueIndex(VideoIdle)");
        ThrowIfError(PowerWriteDCValueIndex(IntPtr.Zero, ref scheme, ref sub, ref setting, onDcSeconds), "PowerWriteDCValueIndex(VideoIdle)");
    }
}

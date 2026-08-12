using System.Runtime.InteropServices;

namespace PowerModeSwitcher;

/// <summary>Best-effort DWM tweaks (dark title bar, rounded corners). Failures are ignored —
/// they only matter on Windows 11, and the window is perfectly usable without them.</summary>
internal static class DwmHelper
{
    private const int DwmwaUseImmersiveDarkMode = 20;
    private const int DwmwaWindowCornerPreference = 33;
    private const int DwmwcpRound = 2;

    [DllImport("dwmapi.dll")]
    private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attribute, ref int value, int valueSize);

    public static void ApplyDarkTitleBar(IntPtr hwnd, bool dark)
    {
        try
        {
            int value = dark ? 1 : 0;
            DwmSetWindowAttribute(hwnd, DwmwaUseImmersiveDarkMode, ref value, sizeof(int));
        }
        catch
        {
            // older Windows without this attribute — ignore
        }
    }

    public static void PreferRoundedCorners(IntPtr hwnd)
    {
        try
        {
            int preference = DwmwcpRound;
            DwmSetWindowAttribute(hwnd, DwmwaWindowCornerPreference, ref preference, sizeof(int));
        }
        catch
        {
            // pre-Windows 11 — ignore
        }
    }
}

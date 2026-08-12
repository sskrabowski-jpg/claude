using System.Drawing;
using System.Linq;
using Microsoft.Win32;

namespace PowerModeSwitcher;

/// <summary>Windows 11 style colors/fonts, matching the system light/dark setting.</summary>
internal static class Theme
{
    public static bool IsDark => ReadIsSystemDark();

    public static readonly Color Accent = Color.FromArgb(0x0F, 0x6C, 0xBD);

    public static Color WindowBackground => IsDark ? Color.FromArgb(32, 32, 32) : Color.FromArgb(243, 243, 243);
    public static Color CardBackground => IsDark ? Color.FromArgb(44, 44, 44) : Color.White;
    public static Color CardBorder => IsDark ? Color.FromArgb(58, 58, 58) : Color.FromArgb(229, 229, 229);
    public static Color TextPrimary => IsDark ? Color.White : Color.FromArgb(27, 27, 27);
    public static Color TextSecondary => IsDark ? Color.FromArgb(197, 197, 197) : Color.FromArgb(93, 93, 93);

    private static bool ReadIsSystemDark()
    {
        try
        {
            using var key = Registry.CurrentUser.OpenSubKey(
                @"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize");
            return key?.GetValue("AppsUseLightTheme") is int lightMode && lightMode == 0;
        }
        catch
        {
            return false;
        }
    }

    public static Font DisplayFont(float size, FontStyle style = FontStyle.Regular)
    {
        string[] preferred = { "Segoe UI Variable Display", "Segoe UI Variable Text", "Segoe UI" };
        var installed = FontFamily.Families.Select(f => f.Name).ToHashSet(StringComparer.OrdinalIgnoreCase);

        foreach (var name in preferred)
        {
            if (installed.Contains(name))
                return new Font(name, size, style);
        }

        return new Font(FontFamily.GenericSansSerif, size, style);
    }
}

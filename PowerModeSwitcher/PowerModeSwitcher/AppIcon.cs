using System.Drawing;
using System.Windows.Forms;

namespace PowerModeSwitcher;

/// <summary>Loads the icon embedded in the exe (via ApplicationIcon) once and caches it.</summary>
internal static class AppIcon
{
    private static Icon? _cached;

    public static Icon Current => _cached ??= Load();

    private static Icon Load()
    {
        try
        {
            var extracted = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            if (extracted != null)
                return extracted;
        }
        catch
        {
            // fall through to the system default below
        }

        return SystemIcons.Application;
    }
}

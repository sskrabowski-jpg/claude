using System.Threading;

namespace PowerModeSwitcher;

internal static class Program
{
    [STAThread]
    private static void Main()
    {
        using var singleInstanceMutex = new Mutex(initiallyOwned: true, "PowerModeSwitcher.SingleInstance", out bool createdNew);
        if (!createdNew)
        {
            MessageBox.Show(
                "PowerModeSwitcher уже запущен — смотрите значок в трее.",
                "PowerModeSwitcher",
                MessageBoxButtons.OK,
                MessageBoxIcon.Information);
            return;
        }

        ApplicationConfiguration.Initialize();
        Application.Run(new TrayContext());
    }
}

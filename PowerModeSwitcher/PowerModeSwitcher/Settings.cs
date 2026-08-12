using System.Text.Json;

namespace PowerModeSwitcher;

public enum PowerProfile
{
    Meeting,
    Workplace,
}

public class AppSettings
{
    public PowerProfile Profile { get; set; } = PowerProfile.Workplace;

    /// <summary>"Turn off display after" values captured on first run, so we can restore
    /// them once we stop overriding the timeout (e.g. when the external monitor is unplugged).</summary>
    public uint? BaselineVideoIdleAcSeconds { get; set; }
    public uint? BaselineVideoIdleDcSeconds { get; set; }

    private static string SettingsPath
    {
        get
        {
            string dir = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),
                "PowerModeSwitcher");
            Directory.CreateDirectory(dir);
            return Path.Combine(dir, "settings.json");
        }
    }

    public static AppSettings Load()
    {
        try
        {
            string path = SettingsPath;
            if (!File.Exists(path))
                return new AppSettings();

            string json = File.ReadAllText(path);
            return JsonSerializer.Deserialize<AppSettings>(json) ?? new AppSettings();
        }
        catch
        {
            return new AppSettings();
        }
    }

    public void Save()
    {
        string json = JsonSerializer.Serialize(this, new JsonSerializerOptions { WriteIndented = true });
        File.WriteAllText(SettingsPath, json);
    }
}

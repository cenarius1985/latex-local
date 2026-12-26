using System;
using System.IO;
using System.Net;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using System.Drawing;

[assembly: System.Reflection.AssemblyVersion("2.0.0.5")]
[assembly: System.Reflection.AssemblyInformationalVersion("2.0.0-beta.5")]

static class Updates
{
    public const string Current = "windows-v2.0.0-beta.5";
    public const string Staging = "LaTeXLocal.Update.exe";
    const string Base = "https://github.com/cenarius1985/latex-local/releases/download/";
    const string Api = "https://api.github.com/repos/cenarius1985/latex-local/releases?per_page=30";
    const string AssetName = "LaTeX-Local-Setup.exe";

    public class Asset
    {
        public string name { get; set; }
        public string browser_download_url { get; set; }
        public string digest { get; set; }
    }
    public class Release
    {
        public string tag_name { get; set; }
        public bool draft { get; set; }
        public Asset[] assets { get; set; }
    }

    public static Version VersionOf(string tag)
    {
        var match = Regex.Match(tag ?? "", @"\Awindows-v(\d+\.\d+\.\d+)(?:-beta\.(\d+))?\z");
        Version version;
        if (!match.Success || !Version.TryParse(match.Groups[1].Value, out version)) return null;
        int beta = Int32.MaxValue;
        if (match.Groups[2].Success && (!Int32.TryParse(match.Groups[2].Value, out beta) || beta < 1 || beta == Int32.MaxValue)) return null;
        return new Version(version.Major, version.Minor, version.Build, beta);
    }

    public static Release Select(string json)
    {
        Release best = null;
        Version newest = VersionOf(Current);
        foreach (var release in new JavaScriptSerializer().Deserialize<Release[]>(json))
        {
            var v = VersionOf(release.tag_name);
            if (release.draft || v == null || v <= newest || release.assets == null) continue;
            var asset = Array.Find(release.assets, a => a.name == AssetName &&
                a.browser_download_url == Base + release.tag_name + "/" + AssetName &&
                Regex.IsMatch(a.digest ?? "", @"\Asha256:[0-9a-f]{64}\z"));
            if (asset == null) continue;
            release.assets = new [] { asset };
            best = release;
            newest = v;
        }
        return best;
    }

    public static Release Check()
    {
        try
        {
            ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12;
            var request = (HttpWebRequest)WebRequest.Create(Api);
            request.UserAgent = "LaTeX-Local/" + Current;
            request.Timeout = request.ReadWriteTimeout = 4000;
            using (var response = request.GetResponse())
            using (var stream = new StreamReader(response.GetResponseStream()))
                return Select(stream.ReadToEnd());
        }
        catch (WebException) { return null; } // Sin conexión se abre la versión instalada.
        catch (IOException) { return null; }
        catch (ArgumentException) { return null; }
        catch (InvalidOperationException) { return null; }
    }

    public static bool Confirm(IWin32Window owner, string tag)
    {
        using (var form = new Form {
            Text = Language.Pick("Actualización disponible", "Update available"),
            ClientSize = new Size(510,184), StartPosition = FormStartPosition.CenterParent,
            FormBorderStyle = FormBorderStyle.FixedDialog, Font = new Font("Segoe UI", 10),
            MinimizeBox = false, MaximizeBox = false })
        {
            var text = new Label { Left = 22, Top = 18, Width = 466, Height = 106,
                Text = "LaTeX Local   " + Current.Substring(9) + "  →  " + tag.Substring(9) + "\n\n" +
                Language.Pick("Guarda los documentos abiertos. La actualización descargará el instalador de GitHub y reiniciará los servicios locales. Se conservarán tus proyectos y cuentas.",
                "Save your open documents. The update will download the installer from GitHub and restart local services. Your projects and accounts will be kept.") };
            var later = new Button { Left = 205, Top = 130, Width = 125, Height = 36, DialogResult = DialogResult.Cancel, Text = Language.Pick("Más tarde", "Later") };
            var now = new Button { Left = 340, Top = 130, Width = 145, Height = 36, DialogResult = DialogResult.OK, Text = Language.Pick("Actualizar", "Update"), BackColor = Color.FromArgb(70,47,225), ForeColor = Color.White, FlatStyle = FlatStyle.Flat };
            form.Controls.AddRange(new Control[] { text, later, now });
            form.CancelButton = later;
            return form.ShowDialog(owner) == DialogResult.OK;
        }
    }

    public static bool Test()
    {
        string next = "windows-v" + (VersionOf(Current).Major + 1) + ".0.0-beta.10";
        var data = new [] { new Release { tag_name = next, assets = new [] {
            new Asset { name = AssetName, browser_download_url = Base + next + "/" + AssetName, digest = "sha256:" + new string('a',64) }
        } } };
        var serializer = new JavaScriptSerializer();
        string json = serializer.Serialize(data);
        return Select(json) != null && Select(json.Replace("sha256:", "bad:")) == null
            && Select(json.Replace("github.com", "example.org")) == null && Select(json.Replace(next,Current)) == null
            && VersionOf("windows-v2.0.0-beta.10") > VersionOf("windows-v2.0.0-beta.9")
            && VersionOf("windows-v2.0.0") > VersionOf("windows-v2.0.0-beta.10");
    }
}

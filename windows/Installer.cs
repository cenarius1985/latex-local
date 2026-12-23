using System;
using System.Drawing;
using System.Diagnostics;
using System.IO;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Win32;

class Installer : Form
{
    const string Product = "LaTeX Local";
    const string Key = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\LaTeXLocal";
    const string Settings = @"Software\LaTeXLocal";
    const string Once = @"Software\Microsoft\Windows\CurrentVersion\RunOnce";
    static readonly string Home = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), @"Programs\LaTeXLocal");
    static readonly string Exe = Path.Combine(Home, "LaTeXLocal.exe");
    static readonly string Link = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), Product + ".lnk");
    static string PathSetting()
    {
        return (string)Registry.GetValue(@"HKEY_CURRENT_USER\" + Settings, "Folder", null)
            ?? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "LaTeX Local");
    }

    static void Register()
    {
        dynamic shell = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
        if (File.Exists(Link) && !String.Equals(shell.CreateShortcut(Link).TargetPath, Exe, StringComparison.OrdinalIgnoreCase))
            throw new IOException("Ya existe otro acceso directo llamado LaTeX Local en el escritorio. Renómbralo para continuar.");
        dynamic link = shell.CreateShortcut(Link);
        link.TargetPath = Exe;
        link.Arguments = "/open";
        link.WorkingDirectory = Home;
        link.IconLocation = Exe + ",0";
        link.Save();
        using (var key = Registry.CurrentUser.CreateSubKey(Key))
        {
            key.SetValue("DisplayName", Product);
            key.SetValue("DisplayIcon", Exe);
            key.SetValue("UninstallString", "\"" + Exe + "\" /uninstall");
            key.SetValue("NoModify", 1);
            key.SetValue("NoRepair", 1);
        }
    }

    static void Uninstall()
    {
        if (!String.Equals(Application.ExecutablePath, Exe, StringComparison.OrdinalIgnoreCase)) return;
        string root = PathSetting();
        if (MessageBox.Show("¿Detener LaTeX Local y quitar el programa y su acceso directo?\n\nSe conservan la distribución WSL, Kiri y todos los datos en\n" + root,
            Product, MessageBoxButtons.YesNo, MessageBoxIcon.Question) != DialogResult.Yes) return;
        Runtime.Stop(root);
        dynamic shell = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
        if (File.Exists(Link) && String.Equals(shell.CreateShortcut(Link).TargetPath, Exe, StringComparison.OrdinalIgnoreCase))
            File.Delete(Link);
        foreach (string file in new [] { "bootstrap.sh", "payload.zip", "kiri.deb", "ubuntu.tar.gz" })
            File.Delete(Path.Combine(Home, file));
        Registry.CurrentUser.DeleteSubKey(Key, false);
        // El ejecutable sigue bloqueado hasta que termina este proceso.
        var cleanup = new ProcessStartInfo(Path.Combine(Environment.SystemDirectory, @"WindowsPowerShell\v1.0\powershell.exe"),
            "-NoProfile -NonInteractive -Command \"Wait-Process -Id " + Process.GetCurrentProcess().Id +
            " -ErrorAction SilentlyContinue; Remove-Item -LiteralPath $env:LATEX_LAUNCHER -Force\"")
            { UseShellExecute = false, CreateNoWindow = true };
        cleanup.EnvironmentVariables["LATEX_LAUNCHER"] = Exe;
        Process.Start(cleanup).Dispose();
    }

    TextBox folder = new TextBox();
    CheckBox consent = new CheckBox();
    Button browse = new Button(), install = new Button();
    ProgressBar bar = new ProgressBar();
    Label status = new Label();
    bool busy;
    string mode;

    T Place<T>(T c, string text, int x, int y, int width, int height) where T : Control
    {
        c.Text = text;
        c.SetBounds(x,y,width,height);
        Controls.Add(c);
        return c;
    }

    Installer(string arg)
    {
        mode = arg;
        Font = new Font("Segoe UI", 10);
        AutoScaleMode = AutoScaleMode.Font;
        Text = Product;
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        StartPosition = FormStartPosition.CenterScreen;
        BackColor = Color.White;
        ForeColor = Color.FromArgb(29,38,72);
        FormBorderStyle = FormBorderStyle.FixedDialog;
        MaximizeBox = false;
        ClientSize = new Size(612, 370);
        Place(new Label(), "∫   LaTeX Local", 26, 20, 540, 50).Font = new Font(Font.FontFamily, 21, FontStyle.Bold);
        bool interactive = mode == "";
        if (interactive)
        {
            Place(new Label(), "Carpeta de proyectos y datos", 30, 85, 540, 25).Font = new Font(Font, FontStyle.Bold);
            Place(folder, PathSetting(), 30, 115, 437, 30);
            Place(browse, "Elegir…", 478, 112, 100, 32).Click += delegate {
                using (var pick = new FolderBrowserDialog { Description = "Elige una carpeta local vacía o la instalación anterior", SelectedPath = folder.Text })
                    if (pick.ShowDialog() == DialogResult.OK) folder.Text = pick.SelectedPath;
            };
            Place(new Label(), "Aquí se guardarán los proyectos, las cuentas, los respaldos y el disco de Linux. Se conservarán al desinstalar.", 30, 155, 550, 54);
            Place(consent, "Acepto instalar WSL2, Ubuntu, Kiri y los componentes de LaTeX Local. Requiere Internet y Windows puede pedir un reinicio.", 30, 212, 550, 64);
            Place(install, "Instalar", 435, 300, 143, 42);
            install.BackColor = Color.FromArgb(70,47,225);
            install.ForeColor = Color.White;
            install.FlatStyle = FlatStyle.Flat;
            install.Enabled = false;
            consent.CheckedChanged += delegate { install.Enabled = consent.Checked; };
            install.Click += delegate { Begin(); };
            AcceptButton = install;
        }
        else
        {
            folder.Text = PathSetting();
            ClientSize = new Size(612,170);
            Shown += delegate { Begin(); };
        }
        Place(status, "", 30, interactive ? 285 : 78, interactive ? 390 : 550, 48);
        Place(bar, "", 30, interactive ? 338 : 130, interactive ? 386 : 546, 6).Visible = false;
        FormClosing += (s,e) => { if (busy && e.CloseReason == CloseReason.UserClosing) e.Cancel = true; };
        Runtime.Report = message => BeginInvoke((Action)(() => status.Text = message));
    }

    async void Begin()
    {
        bool setup = mode != "/open";
        busy = bar.Visible = true;
        bar.Style = ProgressBarStyle.Marquee;
        install.Enabled = browse.Enabled = consent.Enabled = folder.Enabled = false;
        try
        {
            string root = Runtime.VerifyPath(folder.Text);
            if (root.Equals(Home, StringComparison.OrdinalIgnoreCase) || root.StartsWith(Home + "\\", StringComparison.OrdinalIgnoreCase))
                throw new Exception("La carpeta de datos debe estar fuera del programa.");
            if (setup)
            {
                Directory.CreateDirectory(Home);
                if (!String.Equals(Application.ExecutablePath, Exe, StringComparison.OrdinalIgnoreCase))
                    File.Copy(Application.ExecutablePath, Exe, true);
                using (var settings = Registry.CurrentUser.CreateSubKey(Settings)) settings.SetValue("Folder", root);
            }
            await Task.Run(() => Runtime.Start(root, Home, setup));
            if (setup) Register();
            Process.Start("http://localhost:18765/proyectos");
            if (setup) MessageBox.Show("En una instalación nueva entra con admin@latex.cl y la clave latexlocal. Deberás cambiarla al ingresar.\n\nSi ya tenías cuenta, conserva tu contraseña.", Product);
        }
        catch (RestartRequired)
        {
            if (mode == "/resume")
            {
                MessageBox.Show("WSL2 sigue sin estar disponible. Comprueba la virtualización y Windows Update.", Product);
                busy = false;
                Close();
                return;
            }
            using (var key = Registry.CurrentUser.CreateSubKey(Settings)) key.SetValue("Resume", 1);
            using (var key = Registry.CurrentUser.CreateSubKey(Once)) key.SetValue("LaTeXLocal", "\"" + Exe + "\" /resume");
            MessageBox.Show("Reinicia Windows para completar WSL2. La instalación continuará al iniciar sesión.", Product);
        }
        catch (Exception ex)
        {
            MessageBox.Show(ex.Message, Product, MessageBoxButtons.OK, MessageBoxIcon.Error);
            if (mode == "")
            {
                busy = bar.Visible = false;
                install.Enabled = browse.Enabled = consent.Enabled = folder.Enabled = true;
                status.Text = "Puedes reintentar la instalación.";
                return;
            }
            Environment.ExitCode = 1;
        }
        busy = false;
        Close();
    }

    [STAThread]
    static int Main(string[] args)
    {
        string mode = args.Length == 0 ? "" : args[0];
        bool created;
        using (var mutex = new Mutex(true, @"Local\LaTeXLocalInstaller", out created))
        {
            if (!created) return 2;
            Application.EnableVisualStyles();
            if (mode == "/self-test")
            {
                try
                {
                    Runtime.CheckPackage();
                    using (var form = new Installer(""))
                    {
                        if (form.install.Enabled) return 3;
                        form.consent.Checked = true;
                        if (!form.install.Enabled) return 4;
                    }
                    try { Runtime.VerifyPath(Path.GetPathRoot(Exe)); return 5; }
                    catch (Exception) {}
                    return 0;
                }
                catch { return 1; }
            }
            if (mode != "" && !String.Equals(Application.ExecutablePath, Exe, StringComparison.OrdinalIgnoreCase)) return 3;
            if (mode == "/resume")
            {
                using (var key = Registry.CurrentUser.OpenSubKey(Settings, true))
                {
                    if (key == null || !Object.Equals(key.GetValue("Resume"), 1)) return 3;
                    key.DeleteValue("Resume");
                }
            }
            else if (mode != "" && mode != "/open" && mode != "/uninstall") return 3;
            if (mode == "/uninstall")
            {
                try { Uninstall(); }
                catch (Exception ex) { MessageBox.Show(ex.Message, Product); return 1; }
            }
            else Application.Run(new Installer(mode));
            return Environment.ExitCode;
        }
    }
}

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
        Storage.Register(Exe);
        dynamic shell = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
        if (File.Exists(Link) && !String.Equals(shell.CreateShortcut(Link).TargetPath, Exe, StringComparison.OrdinalIgnoreCase))
            throw new IOException(Language.Pick("Ya existe otro acceso directo llamado LaTeX Local en el escritorio. Renómbralo para continuar.", "A different LaTeX Local shortcut already exists. Rename it to continue."));
        dynamic link = shell.CreateShortcut(Link);
        link.TargetPath = Exe;
        link.Arguments = "/open";
        link.WorkingDirectory = Home;
        link.IconLocation = Exe + ",0";
        link.Save();
        using (var key = Registry.CurrentUser.CreateSubKey(Key))
        {
            key.SetValue("DisplayName", Product);
            key.SetValue("DisplayVersion", Updates.Current.Substring(9));
            key.SetValue("DisplayIcon", Exe);
            key.SetValue("UninstallString", "\"" + Exe + "\" /uninstall");
            key.SetValue("NoModify", 1);
            key.SetValue("NoRepair", 1);
        }
    }

    static void Uninstall()
    {
        if (!String.Equals(Application.ExecutablePath, Exe, StringComparison.OrdinalIgnoreCase)) return;
        string root = Runtime.VerifyPath(PathSetting());
        string warning = Language.Pick(
            "Se eliminarán LaTeX Local, su distribución WSL privada, Kiri, la base de datos, las cuentas y los volúmenes. Esta acción es irreversible.\n\nSe conservarán tus documentos, PDF y respaldos en:\n",
            "LaTeX Local, its private WSL distribution, Kiri, database, accounts and volumes will be permanently removed.\n\nDocuments, PDFs and backups will remain in:\n");
        string storageId;
        string documents = Storage.Current(root, out storageId);
        if (MessageBox.Show(warning + documents + Language.Pick("\n\n¿Desinstalar?", "\n\nUninstall?"),
            Product, MessageBoxButtons.YesNo, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) != DialogResult.Yes) return;
        Runtime.UninstallPrivateDisk(root);
        Storage.Unregister(Exe);
        dynamic shell = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
        if (File.Exists(Link) && String.Equals(shell.CreateShortcut(Link).TargetPath, Exe, StringComparison.OrdinalIgnoreCase))
            File.Delete(Link);
        foreach (string file in new [] { "bootstrap.sh", "payload.zip", "kiri.deb", "ubuntu.tar.gz", Updates.Staging, "launcher.new" })
            File.Delete(Path.Combine(Home, file));
        using (var key = Registry.CurrentUser.OpenSubKey(Once, true))
            if (key != null) key.DeleteValue("LaTeXLocal", false);
        Registry.CurrentUser.DeleteSubKey(Key, false);
        Registry.CurrentUser.DeleteSubKey(Settings, false);
        CleanupAfterExit(true);
    }

    static void CleanupAfterExit(bool uninstall)
    {
        // Solo el ejecutable bloqueado y, si queda vacía, la carpeta del programa.
        string finish = uninstall ? "; if ([IO.Directory]::Exists($env:LATEX_PROGRAM) -and [IO.Directory]::GetFileSystemEntries($env:LATEX_PROGRAM).Length -eq 0) { [IO.Directory]::Delete($env:LATEX_PROGRAM,$false) }" : "";
        var cleanup = new ProcessStartInfo(Path.Combine(Environment.SystemDirectory, @"WindowsPowerShell\v1.0\powershell.exe"),
            "-NoProfile -NonInteractive -Command \"Wait-Process -Id " + Process.GetCurrentProcess().Id +
            " -ErrorAction SilentlyContinue; Remove-Item -LiteralPath $env:LATEX_LAUNCHER -Force" + finish + "\"")
            { UseShellExecute = false, CreateNoWindow = true };
        cleanup.EnvironmentVariables["LATEX_LAUNCHER"] = uninstall ? Exe : Path.Combine(Home, Updates.Staging);
        cleanup.EnvironmentVariables["LATEX_PROGRAM"] = Home;
        Process.Start(cleanup).Dispose();
    }

    async Task<bool> OfferUpdate()
    {
        status.Text = Language.Pick("Buscando actualizaciones…", "Checking for updates…");
        string file = Path.Combine(Home, Updates.Staging);
        try
        {
            if (File.Exists(file)) File.Delete(file);
            var next = await Task.Run(() => Updates.Check());
            if (next == null || !Updates.Confirm(this, next.tag_name)) return false;
            await Task.Run(() => Runtime.DownloadUpdate(next.assets[0], file));
            Process.Start(new ProcessStartInfo(file, "/apply") { UseShellExecute = false }).Dispose();
            return true;
        }
        catch (Exception ex)
        {
            try { File.Delete(file); } catch (IOException) {}
            MessageBox.Show(Language.Pick("Se abrirá la versión instalada.\n", "Opening the installed version.\n") + ex.Message, Product);
            return false;
        }
    }

    static void ReplaceLauncher()
    {
        string file = Path.Combine(Home, "launcher.new");
        try
        {
            File.Copy(Application.ExecutablePath, file, true);
            File.Replace(file, Exe, null);
        }
        finally { File.Delete(file); }
    }

    readonly ComboBox wizardLanguage = new ComboBox { DropDownStyle = ComboBoxStyle.DropDownList };
    readonly ComboBox appLanguage = new ComboBox { DropDownStyle = ComboBoxStyle.DropDownList };
    static string Saved(string key)
    {
        var fallback = System.Globalization.CultureInfo.CurrentUICulture.TwoLetterISOLanguageName == "en" ? "en" : "es";
        string value = Registry.GetValue(@"HKEY_CURRENT_USER\" + Settings, key, null) as string;
        return value == "es" || value == "en" ? value : fallback;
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
        Language.English = Saved("WizardLanguage") == "en";
        Text = Product;
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        StartPosition = FormStartPosition.CenterScreen;
        BackColor = Color.White;
        ForeColor = Color.FromArgb(29,38,72);
        FormBorderStyle = FormBorderStyle.FixedDialog;
        MaximizeBox = false;
        ClientSize = new Size(612, 454);
        Place(new Label(), "∫   LaTeX Local", 26, 20, 540, 50).Font = new Font(Font.FontFamily, 21, FontStyle.Bold);
        bool interactive = mode == "";
        if (interactive)
        {
            Place(new Label(), "Idioma del instalador / Setup language", 30, 77, 280, 25);
            var appLabel = Place(new Label(), "", 315, 77, 280, 25);
            Place(wizardLanguage, "", 30, 105, 262, 30);
            Place(appLanguage, "", 315, 105, 263, 30);
            foreach (var combo in new[] { wizardLanguage, appLanguage })
                combo.Items.AddRange(new object[] { "Español", "English" });
            appLanguage.SelectedIndex = Saved("AppLanguage") == "en" ? 1 : 0;
            var heading = Place(new Label(), "", 30, 160, 540, 25);
            heading.Font = new Font(Font, FontStyle.Bold);
            Place(folder, PathSetting(), 30, 192, 437, 30);
            Place(browse, "", 478, 189, 100, 32).Click += delegate {
                using (var pick = new FolderBrowserDialog { Description = Language.Pick("Elige una carpeta local vacía o la instalación anterior", "Choose an empty local folder or your previous installation"), SelectedPath = folder.Text })
                    if (pick.ShowDialog() == DialogResult.OK) folder.Text = pick.SelectedPath;
            };
            var details = Place(new Label(), "", 30, 230, 550, 54);
            Place(consent, "", 30, 284, 550, 64);
            Place(install, "", 435, 380, 143, 42);
            wizardLanguage.SelectedIndexChanged += delegate {
                Language.English = wizardLanguage.SelectedIndex == 1;
                appLabel.Text = Language.Pick("Idioma inicial de la aplicación", "Default app language");
                heading.Text = Language.Pick("Carpeta de proyectos y datos", "Projects and data folder");
                browse.Text = Language.Pick("Elegir…", "Browse…");
                details.Text = Language.Pick("Al desinstalar se conservan los documentos y respaldos. Se eliminan las cuentas, la base de datos y el disco privado de Linux.", "Uninstalling keeps your documents and backups. It removes accounts, the database and the private Linux disk.");
                consent.Text = Language.Pick("Acepto instalar WSL2, Ubuntu, Kiri y los componentes de LaTeX Local. Requiere Internet y Windows puede pedir un reinicio.", "I agree to install WSL2, Ubuntu, Kiri and LaTeX Local components. Internet access is required. Windows may ask you to restart.");
                install.Text = Language.Pick("Instalar", "Install");
                status.Text = "";
            };
            wizardLanguage.SelectedIndex = Language.English ? 1 : 0;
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
        Place(status, "", 30, interactive ? 365 : 78, interactive ? 390 : 550, 48);
        Place(bar, "", 30, interactive ? 418 : 130, interactive ? 386 : 546, 6).Visible = false;
        FormClosing += (s,e) => { if (busy && e.CloseReason == CloseReason.UserClosing) e.Cancel = true; };
        Runtime.Report = message => BeginInvoke((Action)(() => status.Text = message));
    }

    async void Begin()
    {
        bool setup = mode != "/open" && mode != "/storage";
        busy = bar.Visible = true;
        bar.Style = ProgressBarStyle.Marquee;
        wizardLanguage.Enabled = appLanguage.Enabled = install.Enabled = browse.Enabled = consent.Enabled = folder.Enabled = false;
        try
        {
            string root = Runtime.VerifyPath(folder.Text);
            if (root.Equals(Home, StringComparison.OrdinalIgnoreCase) || root.StartsWith(Home + "\\", StringComparison.OrdinalIgnoreCase))
                throw new Exception(Language.Pick("La carpeta de datos debe estar fuera del programa.", "The data folder must be outside the program folder."));
            if (mode == "/storage")
            {
                string id;
                string source = Storage.Current(root, out id);
                using (var pick = new FolderBrowserDialog {
                    Description = Language.Pick("Selecciona una carpeta vacía. Ubicación actual: ", "Choose an empty folder. Current location: ") + source })
                {
                    if (pick.ShowDialog(this) != DialogResult.OK) return;
                    string target = Storage.Validate(pick.SelectedPath, source, root, Home);
                    string question = Language.Pick(
                        "Guarda y cierra los documentos en todos los equipos. Se detendrán los servicios y se copiarán projects y data. Conserva el disco original para WSL y la base de datos.\n\nCopia de respaldo: ",
                        "Save and close documents on every device. Services will stop and projects and data will be copied. Keep the original disk for WSL and the database.\n\nBackup: ")
                        + source + Language.Pick("\nNueva ubicación: ", "\nNew location: ") + target;
                    if (MessageBox.Show(this, question, Product, MessageBoxButtons.YesNo, MessageBoxIcon.Warning,
                        MessageBoxDefaultButton.Button2) != DialogResult.Yes) return;
                    await Task.Run(() => Storage.Change(root, Home, target, Saved("AppLanguage")));
                    MessageBox.Show(Language.Pick("Copia verificada. Carpeta activa: ", "Verified copy. Active folder: ") + target, Product);
                    Process.Start("http://localhost:18765/proyectos");
                    return;
                }
            }
            if (mode == "/open" && Runtime.CanUpdate(root) && await OfferUpdate())
            {
                busy = false;
                Close();
                return;
            }
            if (mode == "/apply" && !Runtime.CanUpdate(root)) throw new IOException("LaTeX Local: " + root);
            if (setup && mode != "/apply")
            {
                Directory.CreateDirectory(Home);
                if (!String.Equals(Application.ExecutablePath, Exe, StringComparison.OrdinalIgnoreCase))
                    File.Copy(Application.ExecutablePath, Exe, true);
                using (var settings = Registry.CurrentUser.CreateSubKey(Settings))
                {
                    settings.SetValue("Folder", root);
                    if (mode == "")
                    {
                        settings.SetValue("WizardLanguage", Language.English ? "en" : "es");
                        settings.SetValue("AppLanguage", appLanguage.SelectedIndex == 1 ? "en" : "es");
                    }
                }
            }
            await Task.Run(() => Runtime.Start(root, Home, setup, Saved("AppLanguage")));
            if (mode == "/apply") ReplaceLauncher();
            if (setup) Register();
            Process.Start("http://localhost:18765/proyectos");
            if (mode == "/apply") MessageBox.Show(Language.Pick("Actualización completada.", "Update complete."), Product);
            else if (setup) MessageBox.Show(Language.Pick("En una instalación nueva entra con admin@latex.cl y la clave latexlocal. Deberás cambiarla al ingresar.\n\nSi ya tenías cuenta, conserva tu contraseña.", "For a new installation, sign in with admin@latex.cl and the password latexlocal. You must change it when you sign in.\n\nExisting passwords are unchanged."), Product);
        }
        catch (RestartRequired)
        {
            if (mode == "/resume")
            {
                MessageBox.Show(Language.Pick("WSL2 sigue sin estar disponible. Comprueba la virtualización y Windows Update.", "WSL2 is still unavailable. Check virtualization and Windows Update."), Product);
                busy = false;
                Close();
                return;
            }
            using (var key = Registry.CurrentUser.CreateSubKey(Settings)) key.SetValue("Resume", 1);
            using (var key = Registry.CurrentUser.CreateSubKey(Once)) key.SetValue("LaTeXLocal", "\"" + Exe + "\" /resume");
            MessageBox.Show(Language.Pick("Reinicia Windows para completar WSL2. La instalación continuará al iniciar sesión.", "Restart Windows to finish enabling WSL2. Setup will resume when you sign in."), Product);
        }
        catch (Exception ex)
        {
            MessageBox.Show(ex.Message, Product, MessageBoxButtons.OK, MessageBoxIcon.Error);
            if (mode == "")
            {
                busy = bar.Visible = false;
                wizardLanguage.Enabled = appLanguage.Enabled = install.Enabled = browse.Enabled = consent.Enabled = folder.Enabled = true;
                status.Text = Language.Pick("Puedes reintentar la instalación.", "You can retry the installation.");
                return;
            }
            Environment.ExitCode = 1;
        }
        finally
        {
            if (mode == "/storage") { busy = false; Close(); }
        }
        if (mode != "/storage") { busy = false; Close(); }
    }

    [STAThread]
    static int Main(string[] args)
    {
        string mode = args.Length == 0 ? "" : args[0];
        bool created;
        using (var mutex = new Mutex(true, @"Local\LaTeXLocalInstaller", out created))
        {
            if (!created)
            {
                if (mode != "/apply") return 2;
                try { if (!mutex.WaitOne(15000)) return 2; }
                catch (AbandonedMutexException) { /* El lanzador terminó tras iniciar el relevo. */ }
            }
            Application.EnableVisualStyles();
            if (mode == "/self-test")
            {
                try
                {
                    Runtime.CheckPackage();
                    if (!Updates.Test()) return 8;
                    using (var form = new Installer(""))
                    {
                        if (form.install.Enabled) return 3;
                        form.appLanguage.SelectedIndex = 0;
                        form.wizardLanguage.SelectedIndex = 1;
                        if (form.install.Text != "Install" || form.appLanguage.SelectedIndex != 0) return 6;
                        form.appLanguage.SelectedIndex = 1;
                        form.wizardLanguage.SelectedIndex = 0;
                        if (form.install.Text != "Instalar" || form.appLanguage.SelectedIndex != 1) return 7;
                        form.consent.Checked = true;
                        if (!form.install.Enabled) return 4;
                    }
                    try { Runtime.VerifyPath(Path.GetPathRoot(Exe)); return 5; }
                    catch (Exception) {}
                    return 0;
                }
                catch { return 1; }
            }
            string expected = mode == "/apply" ? Path.Combine(Home, Updates.Staging) : Exe;
            if (mode != "" && !String.Equals(Application.ExecutablePath, expected, StringComparison.OrdinalIgnoreCase)) return 3;
            if (mode == "/resume")
            {
                using (var key = Registry.CurrentUser.OpenSubKey(Settings, true))
                {
                    if (key == null || !Object.Equals(key.GetValue("Resume"), 1)) return 3;
                    key.DeleteValue("Resume");
                }
            }
            else if (mode != "" && mode != "/open" && mode != "/uninstall" && mode != "/storage" && mode != "/apply") return 3;
            Language.English = Saved("WizardLanguage") == "en";
            if (mode == "/uninstall")
            {
                try { Uninstall(); }
                catch (Exception ex) { MessageBox.Show(ex.Message, Product); return 1; }
            }
            else
            {
                try { Application.Run(new Installer(mode)); }
                finally { if (mode == "/apply") CleanupAfterExit(false); }
            }
            mutex.ReleaseMutex();
            return Environment.ExitCode;
        }
    }
}

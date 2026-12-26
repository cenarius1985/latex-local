using System;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using Microsoft.Win32;

static class Runtime
{
    const string Name = "LaTeX-Local";
    const string Target = "--distribution " + Name + " --user root ";
    static readonly string Wsl = Path.Combine(Environment.SystemDirectory, "wsl.exe");
    public static Action<string> Report = delegate {};
    static string stage;

    static void Step(string message)
    {
        stage = message;
        Report(message);
    }

    static void Extract(string name, string dir)
    {
        using (var input = Assembly.GetExecutingAssembly().GetManifestResourceStream(name))
        using (var output = File.Create(Path.Combine(dir, name))) input.CopyTo(output);
    }

    public static void CheckPackage()
    {
        using (var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream("payload.zip"))
        using (var zip = new ZipArchive(stream))
        {
            foreach (var name in new [] { "docker-compose.yml", "coordinador.py", ".env.example",
                "configure.py", "apps/web/src/i18n/api.en.json", "apps/latex-engine/backend/errores.en.json",
                "apps/web/package.json", "infra/docker/web.Dockerfile" })
                if (zip.GetEntry(name) == null) throw new InvalidDataException(name);
            foreach (var entry in zip.Entries)
                if (entry.FullName.Contains("../") || entry.Name == ".env" ||
                    entry.FullName.StartsWith("projects/") || entry.FullName.StartsWith("data/"))
                    throw new InvalidDataException(entry.FullName);
        }
    }

    static void Download(string url, string file, string hash)
    {
        ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12;
        using (var client = new WebClient())
        {
            client.DownloadProgressChanged += (s,e) => Report(stage + "   " + e.BytesReceived / 1048576 + " MB");
            client.DownloadFileTaskAsync(new Uri(url), file).GetAwaiter().GetResult();
        }
        using (var sha = SHA256.Create())
        using (var input = File.OpenRead(file))
            if (BitConverter.ToString(sha.ComputeHash(input)).Replace("-", "").ToLowerInvariant() != hash)
                throw new InvalidDataException(Language.Pick("La descarga no superó la comprobación SHA-256.", "SHA-256 verification failed for the download."));
    }

    static ProcessStartInfo Command(string args)
    {
        return new ProcessStartInfo(Wsl, args) { UseShellExecute = false, CreateNoWindow = true };
    }

    static int Run(string args)
    {
        var info = Command(args);
        info.RedirectStandardInput = true;
        info.RedirectStandardOutput = info.RedirectStandardError = true;
        info.StandardOutputEncoding = info.StandardErrorEncoding = Encoding.UTF8;
        using (var proc = new Process { StartInfo = info })
        {
            // El coordinador puede imprimir credenciales. Mostrar solo etapas conocidas.
            proc.OutputDataReceived += (s,e) => {
                if (e.Data == null) return;
                if (e.Data.StartsWith("@@ ")) Step(Language.Progress(e.Data.Substring(3)));
                var match = System.Text.RegularExpressions.Regex.Match(e.Data, @"Paso ([1-7]) de 7");
                if (match.Success) Step((Language.English ? new [] { "", "Checking Kiri", "Preparing folders",
                    "Building images and TeX Live. This can take several minutes",
                    "Starting containers", "Checking services", "Validating the compiler",
                    "Checking the owner account" } : new [] { "", "Comprobando Kiri", "Preparando carpetas",
                    "Construyendo imágenes y TeX Live. Puede tardar varios minutos",
                    "Levantando contenedores", "Verificando servicios", "Validando el compilador",
                    "Verificando la cuenta del propietario" })[int.Parse(match.Groups[1].Value)] + "…");
            };
            proc.ErrorDataReceived += delegate {};
            proc.Start();
            proc.StandardInput.Close();
            proc.BeginOutputReadLine();
            proc.BeginErrorReadLine();
            proc.WaitForExit();
            return proc.ExitCode;
        }
    }

    static void Require(string args)
    {
        int result = Run(args);
        if (result != 0) throw new Exception(stage + Language.Pick("\nWSL devolvió el código ", "\nWSL returned code ") + result +
            Language.Pick(". Revisa la conexión, la virtualización y el espacio libre. Puedes volver a intentar con la misma carpeta.", ". Check your connection, virtualization and free disk space. You can retry with the same folder."));
    }

    public static void DownloadUpdate(Updates.Asset asset, string path)
    {
        Step(Language.Pick("Descargando actualización…", "Downloading update…"));
        Download(asset.browser_download_url, path, asset.digest.Substring(7));
    }

    static string Registered()
    {
        using (var key = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Lxss"))
        {
            if (key == null) return null;
            foreach (string id in key.GetSubKeyNames())
            using (var item = key.OpenSubKey(id))
                if (item != null && Name.Equals(item.GetValue("DistributionName") as string, StringComparison.OrdinalIgnoreCase))
                    return ((string)item.GetValue("BasePath")).Replace(@"\\?\", "").TrimEnd('\\');
        }
        return null;
    }

    static string Disk(string root) { return Path.Combine(root, "SistemaWSL"); }
    static string Marker(string root) { return Path.Combine(root, ".latex-local-wsl"); }
    static bool Own(string root)
    {
        return String.Equals(Disk(root), Registered(), StringComparison.OrdinalIgnoreCase)
            && File.Exists(Marker(root)) && File.ReadAllText(Marker(root)) == Name
            && File.Exists(Path.Combine(Disk(root), "ext4.vhdx"));
    }

    public static void Stop(string root)
    {
        if (Own(root))
        {
            Step(Language.Pick("Deteniendo la distribución privada…", "Stopping the private distribution…"));
            // Permitir que PostgreSQL cierre antes de detener el disco de WSL.
            Require(Target + "--exec /bin/bash -c \"if test -f /opt/latex-local/docker-compose.yml && systemctl is-active --quiet kiri; then cd /opt/latex-local && DOCKER_HOST=unix:///run/kiri/docker.sock /usr/libexec/kiri/bin/docker compose stop --timeout 45; fi\"");
            Require("--terminate " + Name);
        }
    }

    public static bool CanUpdate(string root) { return Own(root); }

    // Solo se admite una carpeta de datos residual si no contiene nada más.
    public static bool DocumentsOnly(string root)
    {
        if (!Directory.Exists(root)) return false;
        string[] entries = Directory.GetFileSystemEntries(root);
        return entries.Length == 2 && Array.TrueForAll(entries, path =>
            (Path.GetFileName(path) == "projects" || Path.GetFileName(path) == "data") &&
            Directory.Exists(path) && (File.GetAttributes(path) & FileAttributes.ReparsePoint) == 0);
    }

    static void CheckPrivateDisk(string root)
    {
        if (!Own(root) || (File.GetAttributes(root) & FileAttributes.ReparsePoint) != 0 ||
            (File.GetAttributes(Disk(root)) & FileAttributes.ReparsePoint) != 0 ||
            (File.GetAttributes(Path.Combine(Disk(root), "ext4.vhdx")) & FileAttributes.ReparsePoint) != 0 ||
            Directory.GetFileSystemEntries(Disk(root)).Length != 1)
            throw new IOException(Language.Pick("No se pudo confirmar el disco exclusivo de LaTeX Local. No se borrará.",
                "Cannot verify the dedicated LaTeX Local disk. It will not be removed."));
    }

    public static void UninstallPrivateDisk(string root)
    {
        if (Registered() != null)
        {
            CheckPrivateDisk(root);
            Stop(root);
            CheckPrivateDisk(root);
            Step(Language.Pick("Quitando la distribución privada…", "Removing private distribution…"));
            Require("--unregister " + Name);
            if (Registered() != null) throw new IOException("WSL: " + Name);
        }
        // WSL normalmente retira también el directorio de importación.
        if (Directory.Exists(Disk(root)) && Directory.GetFileSystemEntries(Disk(root)).Length == 0)
            Directory.Delete(Disk(root), false);
        if (Directory.Exists(Disk(root)))
            throw new IOException(Language.Pick("WSL dejó archivos en ", "WSL left files in ") + Disk(root));
        if (File.Exists(Marker(root)) && File.ReadAllText(Marker(root)) == Name) File.Delete(Marker(root));
    }

    public static string VerifyPath(string input)
    {
        if (String.IsNullOrWhiteSpace(input) || !System.Text.RegularExpressions.Regex.IsMatch(input, @"^[a-zA-Z]:\\"))
            throw new Exception(Language.Pick("Elige una carpeta en un disco local.", "Choose a folder on a local drive."));
        string root = Path.GetFullPath(input).TrimEnd('\\');
        var drive = new DriveInfo(root.Substring(0, 1));
        if (root.Length < 4 || root.Length > 190 || drive.DriveType != DriveType.Fixed || drive.DriveFormat != "NTFS")
            throw new Exception(Language.Pick("Selecciona una subcarpeta en un disco NTFS local.", "Select a subfolder on a local NTFS drive."));
        if (Registered() != null && !Own(root))
            throw new Exception(Language.Pick("Ya existe LaTeX-Local en WSL. Usa la carpeta original. No se reemplazará su disco.", "LaTeX-Local already exists in WSL. Use the original folder. The disk will not be overwritten."));
        if (File.Exists(Path.Combine(Disk(root), "ext4.vhdx")) &&
            (!Directory.Exists(Path.Combine(root, "projects")) || !Directory.Exists(Path.Combine(root, "data"))))
            throw new Exception(Language.Pick("Faltan las carpetas originales projects o data. Comprueba el disco antes de continuar.", "The original projects or data folder is missing. Check the disk before continuing."));
        if (Directory.Exists(root) && Directory.GetFileSystemEntries(root).Length > 0 && !DocumentsOnly(root) &&
            (!File.Exists(Marker(root)) || File.ReadAllText(Marker(root)) != Name))
            throw new Exception(Language.Pick("Usa una carpeta vacía o la carpeta original de esta instalación.", "Use an empty folder or the original installation folder."));
        return root;
    }

    static void Prepare(string root, string dir)
    {
        if (!File.Exists(Wsl) || Run("--version") != 0 || Run("--status") != 0)
        {
            Step(Language.Pick("Habilitando WSL2. Acepta el permiso de Windows…", "Enabling WSL2. Accept the Windows permission request…"));
            if (!File.Exists(Wsl)) throw new Exception(Language.Pick("Actualiza Windows para disponer de WSL2.", "Update Windows to use WSL2."));
            var info = new ProcessStartInfo(Wsl, "--install --no-distribution") { Verb = "runas", UseShellExecute = true };
            using (var proc = Process.Start(info))
            {
                proc.WaitForExit();
                if (proc.ExitCode != 0 && proc.ExitCode != 3010)
                    throw new Exception(Language.Pick("Windows no pudo habilitar WSL2. Comprueba Windows Update y la virtualización.", "Windows could not enable WSL2. Check Windows Update and virtualization."));
            }
            throw new RestartRequired();
        }
        if (Registered() == null)
        {
            if (Array.Exists(System.Net.NetworkInformation.IPGlobalProperties.GetIPGlobalProperties().GetActiveTcpListeners(),
                endpoint => endpoint.Port == 18765))
                throw new Exception(Language.Pick("El puerto local 18765 está ocupado. Libéralo y vuelve a instalar.", "Local port 18765 is in use. Free it before installing."));
            Directory.CreateDirectory(root);
            if (!File.Exists(Marker(root))) File.WriteAllText(Marker(root), Name);
            foreach (string folder in new [] { "projects", "data" }) Directory.CreateDirectory(Path.Combine(root, folder));
            string disk = Path.Combine(Disk(root), "ext4.vhdx");
            if (File.Exists(disk))
            {
                Step(Language.Pick("Reconectando el disco existente…", "Reconnecting the existing disk…"));
                Require("--import-in-place " + Name + " \"" + disk + "\"");
            }
            else
            {
                if (Directory.Exists(Disk(root)) && Directory.GetFileSystemEntries(Disk(root)).Length != 0)
                    throw new Exception(Language.Pick("Comprueba la carpeta SistemaWSL. No se sobrescribirá.", "Check the SistemaWSL folder. It will not be overwritten."));
                string tar = Path.Combine(dir, "ubuntu.tar.gz");
                Step(Language.Pick("Descargando Ubuntu 24.04…", "Downloading Ubuntu 24.04…"));
                Download("https://releases.ubuntu.com/24.04.5/ubuntu-24.04.5-wsl-amd64.wsl", tar,
                    "bb415d824822c4b878125729af451a5d18fb13d1cf5cbed9a7393ad64ac6039e");
                Step(Language.Pick("Creando la distribución privada de WSL2…", "Creating the private WSL2 distribution…"));
                Require("--import " + Name + " \"" + Disk(root) + "\" \"" + tar + "\" --version 2");
                File.Delete(tar);
            }
        }
        if (!Own(root)) throw new Exception(Language.Pick("No se pudo verificar el disco privado de LaTeX Local.", "Could not verify the private LaTeX Local disk."));
        CheckPackage();
        Extract("payload.zip", dir);
        Extract("bootstrap.sh", dir);
        Step(Language.Pick("Descargando Kiri para Linux…", "Downloading Kiri for Linux…"));
        Download("https://download.runkiri.com/kiri_0.3.4_amd64.deb", Path.Combine(dir, "kiri.deb"),
            "e24797d0a8b37a54eced6e838103cee1b60815418ffd52a71b850d192198e444");
    }

    public static void Start(string root, string dir, bool setup, string language)
    {
        try { StartServices(root, dir, setup, language); }
        finally
        {
            if (setup)
                foreach (string name in new [] { "payload.zip", "kiri.deb", "ubuntu.tar.gz" })
                    File.Delete(Path.Combine(dir, name));
        }
    }

    static void StartServices(string root, string dir, bool setup, string language)
    {
        if (setup) Prepare(root, dir);
        if (!Own(root)) throw new Exception(Language.Pick("No se encuentra la instalación original. Comprueba el disco.", "Original installation not found. Check the disk."));
        string script = "/mnt/" + Char.ToLowerInvariant(dir[0]) + dir.Substring(2).Replace('\\','/') + "/bootstrap.sh";
        string storageId;
        string documents = Storage.Current(root, out storageId);
        string bash = Target + "--cd \"" + documents + "\" --exec /bin/bash \"" + script + "\" ";
        if (setup)
        {
            Step(Language.Pick("Configurando el arranque de Linux…", "Configuring Linux startup…"));
            Require(bash + "configure es " + storageId);
            Stop(root);
        }
        Step(Language.Pick("Arrancando WSL2…", "Starting WSL2…"));
        // systemd por sí solo no mantiene viva una instancia WSL.
        Process.Start(Command(Target + "--exec /usr/bin/flock -n /run/latex-keep.lock /usr/bin/sleep infinity")).Dispose();
        Require(bash + (setup ? "install " : "open ") + (language == "en" ? "en" : "es") + " " + storageId);
        if (setup) File.Delete(Path.Combine(dir,"kiri.deb"));
        Step(Language.Pick("Comprobando el acceso desde Windows…", "Checking access from Windows…"));
        for (int attempt = 0; attempt < 45; attempt++)
        {
            var request = (HttpWebRequest)WebRequest.Create("http://localhost:18765/api/sesion");
            request.Timeout = 1500;
            request.Proxy = null;
            request.AllowAutoRedirect = false;
            try { using (var response = (HttpWebResponse)request.GetResponse())
                if (response.StatusCode == HttpStatusCode.OK) return; }
            catch (WebException) {}
            Thread.Sleep(1000);
        }
        throw new Exception(Language.Pick("Comprueba que WSL reenvía localhost y que el puerto 18765 está libre en Windows.", "Check WSL localhost forwarding and make sure port 18765 is available."));
    }
}

class RestartRequired : Exception {}

static class Language
{
    public static bool English;
    public static string Pick(string es, string en) { return English ? en : es; }
    public static string Progress(string stage)
    {
        switch (stage)
        {
            case "packages": return Pick("Instalando Kiri y las herramientas de Linux…", "Installing Kiri and Linux tools…");
            case "kiri": return Pick("Iniciando Kiri…", "Starting Kiri…");
            case "data": return Pick("Preparando LaTeX Local y las carpetas persistentes…", "Preparing LaTeX Local and persistent folders…");
            case "services": return Pick("Iniciando la base de datos, el editor y el compilador…", "Starting the database, editor and compiler…");
            default: return "LaTeX Local";
        }
    }
}

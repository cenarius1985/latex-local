using System;
using System.IO;
using System.Collections.Generic;
using System.Security.Cryptography;
using Microsoft.Win32;

static class Storage
{
    const string Settings = @"Software\LaTeXLocal";
    const string Protocol = @"Software\Classes\latex-local-storage";
    const string Marker = ".latex-store-";
    static readonly string[] Trees = { "projects", "data" };

    public static void Register(string exe)
    {
        using (var key = Registry.CurrentUser.CreateSubKey(Protocol))
        {
            key.SetValue("", "URL:LaTeX Local");
            key.SetValue("URL Protocol", "");
            // Nunca pasar parámetros de la página web al proceso.
            using (var cmd = key.CreateSubKey(@"shell\open\command"))
                cmd.SetValue("", "\"" + exe + "\" /storage");
        }
    }

    public static void Unregister(string exe)
    {
        if (Object.Equals(Registry.GetValue(@"HKEY_CURRENT_USER\" + Protocol + @"\shell\open\command", "", null), "\"" + exe + "\" /storage"))
            Registry.CurrentUser.DeleteSubKeyTree(Protocol, false);
    }

    // Ruta e identidad en un solo valor. No volver a una copia antigua si falta el disco.
    public static string Current(string root, out string id)
    {
        string value = (string)Registry.GetValue(@"HKEY_CURRENT_USER\" + Settings, "Storage", "");
        id = "";
        if (String.IsNullOrEmpty(value)) return root;
        id = value.Substring(0,32);
        string path = value.Substring(32);
        Guid parsed;
        if (!Guid.TryParseExact(id, "N", out parsed) || !File.Exists(Path.Combine(path, "data", Marker + id)))
            throw new IOException(Language.Pick("No se encuentra la carpeta activa. Comprueba el disco: ", "Active folder missing. Check the drive: ") + path);
        CheckPath(path);
        foreach (string tree in Trees)
        {
            CheckPath(Path.Combine(path,tree));
            if (!File.Exists(Path.Combine(path,tree,Marker + id))) throw new IOException(Path.Combine(path,tree));
        }
        return path;
    }

    static void Save(string path, string id)
    {
        using (var key = Registry.CurrentUser.CreateSubKey(Settings))
        {
            if (id == "") key.DeleteValue("Storage", false);
            else key.SetValue("Storage", id + path);
            key.Flush();
        }
    }

    static void CheckPath(string path)
    {
        for (var d = new DirectoryInfo(path); d != null; d = d.Parent)
            if (!d.Exists || (d.Attributes & FileAttributes.ReparsePoint) != 0)
                throw new IOException(Language.Pick("Carpeta ausente o enlace no admitido: ", "Missing folder or unsupported link: ") + d.FullName);
    }

    public static string Validate(string target, params string[] excluded)
    {
        string path = Path.GetFullPath(target).TrimEnd('\\');
        if (path.Length < 4 || path[1] != ':' || path.Length > 190) throw new IOException(target);
        var drive = new DriveInfo(path.Substring(0,1));
        CheckPath(path);
        if (drive.DriveType != DriveType.Fixed || drive.DriveFormat != "NTFS" ||
            Directory.GetFileSystemEntries(path).Length != 0 ||
            Array.Exists(excluded, p => (path + "\\").StartsWith(p + "\\",StringComparison.OrdinalIgnoreCase)))
            throw new IOException(Language.Pick("Elige una carpeta NTFS local vacía fuera de la instalación.", "Choose an empty local NTFS folder outside the installation."));
        return path;
    }

    static string Hash(string path)
    {
        using (var stream = File.Open(path, FileMode.Open, FileAccess.Read, FileShare.Read))
        using (var sha = SHA256.Create()) return Convert.ToBase64String(sha.ComputeHash(stream));
    }

    static void Scan(string root, string relative, Dictionary<string,string> files)
    {
        string path = Path.Combine(root, relative);
        var attr = File.GetAttributes(path);
        if ((attr & FileAttributes.ReparsePoint) != 0) throw new IOException(path);
        if ((attr & FileAttributes.Directory) == 0) { files.Add(relative, Hash(path)); return; }
        files.Add(relative, null);
        foreach (string entry in Directory.GetFileSystemEntries(path))
            Scan(root, Path.Combine(relative, Path.GetFileName(entry)), files);
    }

    static Dictionary<string,string> Snapshot(string root)
    {
        var files = new Dictionary<string,string>(StringComparer.OrdinalIgnoreCase);
        foreach (var tree in Trees) Scan(root, tree, files);
        return files;
    }

    static void Verify(Dictionary<string,string> before, string root)
    {
        var after = Snapshot(root);
        if (after.Count != before.Count) throw new IOException(root);
        foreach (var item in before)
        {
            string hash;
            if (!after.TryGetValue(item.Key, out hash) || hash != item.Value)
                throw new IOException(Path.Combine(root, item.Key));
        }
    }

    public static void CopyVerified(string source, string target)
    {
        CheckPath(source);
        Validate(target,source);
        var files = Snapshot(source);
        foreach (var item in files)
        {
            string to = Path.Combine(target,item.Key);
            if (item.Value == null) Directory.CreateDirectory(to);
            else File.Copy(Path.Combine(source,item.Key),to,false);
        }
        Verify(files, target);
        Verify(files, source);
    }

    public static void Change(string root, string home, string target, string language)
    {
        string oldId;
        string source = Current(root,out oldId);
        if (!Runtime.CanUpdate(root)) throw new IOException(root);
        target = Validate(target, source, root, home);
        Runtime.Stop(root);
        try
        {
            Runtime.Report(Language.Pick("Copiando y verificando archivos…", "Copying and verifying files…"));
            CopyVerified(source, target);
            string id = Guid.NewGuid().ToString("N");
            foreach (string tree in Trees)
                using (new FileStream(Path.Combine(target,tree,Marker + id), FileMode.CreateNew, FileAccess.Write)) {}
            Save(target,id);
            Runtime.Start(root, home, false, language);
        }
        catch (Exception error)
        {
            Save(source,oldId);
            Runtime.Stop(root);
            Runtime.Start(root, home, false, language);
            throw new IOException(Language.Pick("Se restauró la ruta anterior. ", "Original location restored. ") + error.Message, error);
        }
    }
}

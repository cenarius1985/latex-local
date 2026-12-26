param([switch]$I18n)
$ErrorActionPreference = 'Stop'
Push-Location (Split-Path $PSScriptRoot)
try {
    Add-Type -AssemblyName System.Drawing,System.IO.Compression.FileSystem,System.IO.Compression
    $out = [IO.Directory]::CreateDirectory("$PWD\dist\windows").FullName
    $compiler = "$env:windir\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
    $zip = "$out\payload.zip"
    $exe = if ($I18n) { "$out\LaTeX-Local-Setup-i18n.exe" } else { "$out\LaTeX-Local-Setup.exe" }
    git archive --format=zip "--output=$zip" HEAD -- apps packages infra docker-compose.yml .env.example .dockerignore package.json package-lock.json coordinador.py VERSION LICENSE THIRD_PARTY_NOTICES.md
    if ($LASTEXITCODE) { throw 'git archive failed' }
    $archive = [IO.Compression.ZipFile]::Open($zip,'Update')
    try {
        [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, "$PSScriptRoot\configure.py", 'configure.py')
    } finally { $archive.Dispose() }

    $bitmap = [Drawing.Bitmap]::new(64,64)
    $graphics = [Drawing.Graphics]::FromImage($bitmap)
    $graphics.Clear([Drawing.Color]::FromArgb(70,47,225))
    $graphics.TextRenderingHint = 'AntiAliasGridFit'
    $font = [Drawing.Font]::new('Segoe UI Symbol',37)
    $graphics.DrawString([string][char]0x222b,$font,[Drawing.Brushes]::White,12,-3)
    $ico = [Drawing.Icon]::FromHandle($bitmap.GetHicon())
    $stream = [IO.File]::Create("$out\app.ico")
    try { $ico.Save($stream) } finally {
        $stream.Dispose(); $ico.Dispose(); $graphics.Dispose(); $font.Dispose(); $bitmap.Dispose()
    }
    & $compiler /nologo /codepage:65001 /target:winexe /platform:x64 /optimize+ /r:System.IO.Compression.dll /r:Microsoft.CSharp.dll /r:System.Web.Extensions.dll "/win32icon:$out\app.ico" "/resource:$zip,payload.zip" "/resource:$PSScriptRoot\bootstrap.sh,bootstrap.sh" "/out:$exe" windows\Runtime.cs windows\Storage.cs windows\Installer.cs windows\Updates.cs
    if ($LASTEXITCODE) { throw 'Compilation failed' }
    $check = Start-Process -FilePath $exe -ArgumentList '/self-test' -Wait -PassThru -WindowStyle Hidden
    if ($check.ExitCode) { throw "Self-test failed ($($check.ExitCode))" }
    & "$PSScriptRoot\test_storage.ps1" -Installer $exe
    $digest = Get-FileHash $exe
    if (!$I18n) {
        [IO.File]::WriteAllText("$out\SHA256SUMS.txt", $digest.Hash.ToLowerInvariant() + "  LaTeX-Local-Setup.exe" + [Environment]::NewLine)
    }
    $digest
} finally { Pop-Location }

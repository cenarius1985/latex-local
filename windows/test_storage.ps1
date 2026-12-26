# Prueba de la implementación empaquetada sin cambiar el registro ni arrancar WSL.
param([string]$Installer = "$PSScriptRoot\..\dist\windows\LaTeX-Local-Setup.exe")
$ErrorActionPreference = 'Stop'
$assembly = [Reflection.Assembly]::Load([IO.File]::ReadAllBytes((Resolve-Path $Installer).Path))
$storage = $assembly.GetType('Storage', $true)
$base = [IO.Directory]::CreateDirectory((Join-Path ([IO.Path]::GetTempPath()) ('latex-test-' + [guid]::NewGuid().ToString('N')))).FullName
try {
    $from = Join-Path $base 'Antes'
    $to = Join-Path $base 'Después de migrar'
    $null = New-Item -ItemType Directory -Path $to
    $items = @('projects\tesis\main.tex','projects\tesis\.latex-local\history\copia.zip',
               'projects\.archived\artículo\.git\HEAD','data\papers\prueba.pdf','data\plantillas\ejemplo.tex')
    foreach ($item in $items) {
        $file = Join-Path $from $item
        [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($file))
        [IO.File]::WriteAllText($file,$item)
    }
    $copy = $storage.GetMethod('CopyVerified')
    $copy.Invoke($null,[string[]]@($from,$to))
    foreach ($item in $items) {
        if ((Get-FileHash -LiteralPath (Join-Path $from $item)).Hash -ne (Get-FileHash -LiteralPath (Join-Path $to $item)).Hash) { throw $item }
    }
    $nested = [IO.Directory]::CreateDirectory((Join-Path $from 'nested')).FullName
    foreach ($bad in @($nested,$to)) {
        try { $copy.Invoke($null,[string[]]@($from,$bad)); throw 'Aceptó una carpeta inválida' }
        catch [System.Management.Automation.MethodInvocationException] {
            if ($_.Exception.GetBaseException() -isnot [IO.IOException]) { throw }
        }
    }
    Write-Output 'OK: copia verificada, originales conservados, destinos ocupados y anidados rechazados.'
} finally {
    if ((Split-Path $base -Leaf) -match '^latex-test-[0-9a-f]{32}$' -and
        (Split-Path (Resolve-Path -LiteralPath $base).Path -Parent) -eq [IO.Path]::GetTempPath().TrimEnd('\')) {
        Remove-Item -LiteralPath $base -Recurse -Force
    }
}

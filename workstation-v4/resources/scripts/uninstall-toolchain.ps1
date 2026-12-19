[CmdletBinding()]
param([Parameter(Mandatory=$true)][string]$AppDataRoot)
$ErrorActionPreference = 'Stop'
$base = [IO.Path]::GetFullPath($AppDataRoot).TrimEnd([char]92, [char]47)
$root = [IO.Path]::GetFullPath((Join-Path $base 'toolchain'))
if (-not $root.StartsWith($base + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) { throw 'Invalid runtime path' }
$manifestPath = Join-Path $root 'runtime.json'
if (-not (Test-Path -LiteralPath $manifestPath)) { throw 'No owned runtime manifest; nothing removed' }
$manifest = Get-Content -LiteralPath $manifestPath -Raw | ConvertFrom-Json
if ($manifest.owner -ne 'cc-unlock-toolchain') { throw 'Runtime ownership mismatch; nothing removed' }
foreach ($directory in @($base, $root, (Join-Path $root '.venv'))) {
    if (Test-Path -LiteralPath $directory) {
        $item = Get-Item -LiteralPath $directory -Force
        if (($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) { throw "Refusing redirected directory: $directory" }
    }
}
$venv = [IO.Path]::GetFullPath((Join-Path $root '.venv'))
if ($venv -ne (Join-Path $root '.venv')) { throw 'Unexpected environment path' }
if (Test-Path -LiteralPath $venv) { Remove-Item -LiteralPath $venv -Recurse -Force }
Remove-Item -LiteralPath $manifestPath -Force
Write-Output 'Removed cc-unlock isolated runtime only. Client settings, skills, prompts and bundled tools were not changed.'

param(
    [Parameter(Mandatory = $true)][string]$TargetPath,
    [int]$StringsLimit = 40,
    [int]$ImportsLimit = 80,
    [switch]$RunAnalysis
)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
if (-not (Test-Path -LiteralPath $TargetPath)) {
    Write-Error "TARGET_NOT_FOUND: $TargetPath"
    exit 1
}
function Find-R2Tool([string[]]$Names) {
    foreach ($n in $Names) {
        $cmd = Get-Command $n -ErrorAction SilentlyContinue
        if ($cmd) { return $cmd.Source }
    }
    foreach ($dir in @("$env:ProgramFiles\radare2\bin", "$env:LOCALAPPDATA\Programs\radare2\bin", "$env:USERPROFILE\scoop\apps\radare2\current\bin")) {
        foreach ($n in $Names) {
            $p = Join-Path $dir "$n.exe"
            if (Test-Path -LiteralPath $p) { return $p }
        }
    }
    return $null
}
$rabin2 = Find-R2Tool @('rabin2', 'rz-bin')
$r2 = Find-R2Tool @('radare2', 'r2', 'rizin')
if (-not $rabin2 -and -not $r2) {
    Write-Output "NOT_RUN: radare2/rizin not found in PATH."
    exit 2
}
if ($rabin2) {
    Write-Output "=== [1/4] Binary Info ($rabin2 -I) ==="
    & $rabin2 -I $TargetPath
    Write-Output "=== [2/4] Sections ($rabin2 -S) ==="
    & $rabin2 -S $TargetPath
    Write-Output "=== [3/4] Imports (top $ImportsLimit) ==="
    & $rabin2 -i $TargetPath | Select-Object -First $ImportsLimit
    Write-Output "=== [4/4] Strings (top $StringsLimit) ==="
    & $rabin2 -zz $TargetPath | Select-Object -First $StringsLimit
}
if ($RunAnalysis -and $r2) {
    Write-Output "=== [Optional] Function List ($r2 -qc 'aaa; afl') ==="
    & $r2 -q -c "aaa; afl" $TargetPath | Select-Object -First 120
}

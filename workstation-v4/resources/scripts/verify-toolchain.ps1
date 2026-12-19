[CmdletBinding()]
param([Parameter(Mandatory=$true)][string]$RuntimeRoot)
$ErrorActionPreference = 'Stop'
$kit = Join-Path (Split-Path -Parent $PSScriptRoot) 'seep-kit'
$required = @(
    'Tool\mcp\seep_mcp_server.py',
    'Tool\mcp\Tool\safe\radare2\bin\radare2.exe',
    'Tool\mcp\Tool\safe\jadx\bin\jadx.bat',
    'Tool\mcp\Tool\safe\apktool\apktool.jar'
)
$failed = @()
foreach ($relative in $required) {
    if (Test-Path -LiteralPath (Join-Path $kit $relative) -PathType Leaf) {
        Write-Output "OK asset: $relative"
    } else { $failed += $relative; Write-Output "MISSING asset: $relative" }
}
$python = Join-Path $RuntimeRoot '.venv\Scripts\python.exe'
if (Test-Path -LiteralPath $python -PathType Leaf) {
    & $python -c 'import mcp; import importlib.metadata as m; print("OK mcp runtime: " + m.version("mcp"))'
    if ($LASTEXITCODE -ne 0) { $failed += 'mcp import' }
} else { $failed += 'isolated Python'; Write-Output 'MISSING isolated Python runtime' }
Write-Output 'NOT_RUN: MCP handshake, client loading, Java tools and model requests'
if ($failed.Count -gt 0) { Write-Output ("FAILED: " + ($failed -join ', ')); exit 1 }
Write-Output 'OK: bundled assets and isolated Python import; not an end-to-end readiness claim'
exit 0

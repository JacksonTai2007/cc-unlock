# Select only the declared skills; old source directories are not deployment inputs.
function Get-BundleSkillDirectories([string]$Directory) {
    if (-not (Test-Path -LiteralPath $Directory -PathType Container)) { return @() }
    $manifestPath = Join-Path $Directory 'bundle.json'
    if (-not (Test-Path -LiteralPath $manifestPath -PathType Leaf)) {
        return @(Get-ChildItem -LiteralPath $Directory -Directory |
            Where-Object { Test-Path -LiteralPath (Join-Path $_.FullName 'SKILL.md') -PathType Leaf })
    }
    $manifest = [IO.File]::ReadAllText($manifestPath, [Text.Encoding]::UTF8) | ConvertFrom-Json
    if (-not $manifest.skills -or $manifest.skills.Count -eq 0) { throw "Empty skill bundle: $manifestPath" }
    $selected = @()
    foreach ($name in $manifest.skills) {
        if ($name -isnot [string] -or $name -notmatch '^[a-zA-Z0-9][a-zA-Z0-9._-]*$') {
            throw "Invalid skill name in bundle: $manifestPath"
        }
        $path = Join-Path $Directory $name
        if (-not (Test-Path -LiteralPath $path -PathType Container) -or
            -not (Test-Path -LiteralPath (Join-Path $path 'SKILL.md') -PathType Leaf)) {
            throw "Missing declared skill: $name"
        }
        $selected += Get-Item -LiteralPath $path
    }
    return @($selected | Sort-Object -Property Name -Unique)
}

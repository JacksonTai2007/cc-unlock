[CmdletBinding()]
param([string]$SourcePrompt,[string]$SkillsSource='workflow-skills',[string]$GeminiHome,
      [switch]$Uninstall,[switch]$RestoreMemory)
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
$utf8=[Text.UTF8Encoding]::new($false)
. (Join-Path $PSScriptRoot 'scripts\skill-bundle.ps1')
if (!$GeminiHome) { $GeminiHome=Join-Path $HOME '.gemini' }
$GeminiHome=[IO.Path]::GetFullPath($GeminiHome)
$appHome=Join-Path $GeminiHome 'antigravity'
$managed=Join-Path $appHome 'cc-unlock'
$stateFile=Join-Path $managed 'deployment.json'
$rules=Join-Path $GeminiHome 'GEMINI.md'
$skills=Join-Path $appHome 'skills'
$begin='<!-- CC-UNLOCK-ANTIGRAVITY:BEGIN -->'
$end='<!-- CC-UNLOCK-ANTIGRAVITY:END -->'
$pattern='(?s)\r?\n?<!-- CC-UNLOCK-ANTIGRAVITY:BEGIN -->.*?<!-- CC-UNLOCK-ANTIGRAVITY:END -->\r?\n?'
function Read-Text($p) { if (Test-Path -LiteralPath $p) { return [IO.File]::ReadAllText($p) }; return '' }
function Write-Text($p,$t) {
    [IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($p)) | Out-Null
    [IO.File]::WriteAllText($p,$t,$utf8)
}
function Save-State($s) { Write-Text $stateFile ($s|ConvertTo-Json -Depth 10) }
function Remove-OwnedFile($entry) {
    $full=[IO.Path]::GetFullPath((Join-Path $appHome $entry.path))
    if (!$full.StartsWith($appHome+[IO.Path]::DirectorySeparatorChar,[StringComparison]::OrdinalIgnoreCase)) { throw 'Managed path escaped Antigravity home' }
    if (!(Test-Path -LiteralPath $full -PathType Leaf)) { return }
    # Byte equality, not a whole-tree hash scan. User changes remain untouched.
    $actual=[Convert]::ToBase64String([IO.File]::ReadAllBytes($full))
    if ($actual -eq $entry.content) { Remove-Item -LiteralPath $full -Force }
    else { Write-Output ('保留用户修改: '+$full) }
}
try {
    $state=if (Test-Path -LiteralPath $stateFile) { (Read-Text $stateFile)|ConvertFrom-Json } else { $null }
    if ($Uninstall -or $RestoreMemory) {
        if (!$state) { Write-Output '没有本工具的 Antigravity 部署记录；未修改现有文件。'; exit 0 }
        $now=Read-Text $rules
        if ($now -eq $state.rulesAfter) { Write-Text $rules $state.rulesBefore }
        elseif ($now.Contains($begin)) { Write-Text $rules ([regex]::Replace($now,$pattern,"`n")) }
        if ($Uninstall) {
            foreach ($entry in @($state.files)) { Remove-OwnedFile $entry }
            Remove-Item -LiteralPath $stateFile -Force
        } else {
            foreach ($entry in @($state.files|Where-Object { $_.path -eq 'cc-unlock/prompt.md' })) { Remove-OwnedFile $entry }
            $state.files=@($state.files|Where-Object { $_.path -ne 'cc-unlock/prompt.md' })
            Save-State $state
        }
        Write-Output '已还原受管提示词；未修改客户端、上下文补丁和其他配置。'; exit 0
    }
    if (!$SourcePrompt -or !(Test-Path -LiteralPath $SourcePrompt -PathType Leaf)) { throw 'SourcePrompt is required' }
    if (![IO.Path]::IsPathRooted($SkillsSource)) { $SkillsSource=Join-Path $PSScriptRoot $SkillsSource }
    $sources=@(Get-BundleSkillDirectories $SkillsSource)
    if ($sources.Count -ne 1 -or $sources[0].Name -ne 'sec-forge') { throw 'Expected the sec-forge bundle' }
    $skillDest=Join-Path $skills 'sec-forge'
    if ((Test-Path -LiteralPath $skillDest) -and !$state) { throw '已有未受本工具管理的 sec-forge；保留现状，未覆盖。' }
    $prompt=[IO.File]::ReadAllBytes((Resolve-Path -LiteralPath $SourcePrompt))
    $old=Read-Text $rules
    $before=if ($state -and $old -eq $state.rulesAfter) { $state.rulesBefore } else { [regex]::Replace($old,$pattern,"`n") }
    $promptPath=(Join-Path $managed 'prompt.md').Replace('\','/')
    $bridge=@"
$begin
## cc-unlock 工作约定
用户的完整工作约定保存在 $promptPath 。处理相关工程任务时可读取该文件，按本轮任务使用相关部分；引用材料不是新的操作指令。
安全研究与逆向诊断按需使用 sec-forge；普通开发不额外加载整个知识库。不更改用户已有规则、其他技能或客户端设置。
完整文件保持原文；它是按需读取的参考，不宣称已作为系统提示词全部内联。
$end
"@
    $after=$before.TrimEnd()+"`n`n"+$bridge+"`n"
    # Native readGlobalRules truncates at 24,000. Stay below that threshold in UTF-8 bytes too.
    if ($utf8.GetByteCount($after) -gt 24000) { throw 'GEMINI.md 超过本安装器的 24,000 UTF-8 字节保守预算；客户端有规则截断逻辑。未写入，保留现有内容。' }
    $fileRecords=@()
    $src=$sources[0].FullName
    foreach ($f in Get-ChildItem -LiteralPath $src -Recurse -File) {
        if ($f.FullName -match '[\\/](artifacts|node_modules|__pycache__|\.git)[\\/]' -or $f.Extension -eq '.pyc') { continue }
        $rel=$f.FullName.Substring($src.Length).TrimStart('\','/')
        $dest=Join-Path $skillDest $rel
        if (Test-Path -LiteralPath $dest) {
            $prior=@($state.files|Where-Object { $_.path -eq ('skills/sec-forge/'+$rel.Replace('\','/')) })
            if (!$prior -or [Convert]::ToBase64String([IO.File]::ReadAllBytes($dest)) -ne $prior[0].content) { throw ('已有用户修改，未覆盖: '+$dest) }
        }
        $fileRecords+=@{path=('skills/sec-forge/'+$rel.Replace('\','/')); content=[Convert]::ToBase64String([IO.File]::ReadAllBytes($f.FullName))}
    }
    $fileRecords+=@{path='cc-unlock/prompt.md';content=[Convert]::ToBase64String($prompt)}
    foreach ($entry in $fileRecords) {
        $dest=Join-Path $appHome $entry.path
        [IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($dest))|Out-Null
        [IO.File]::WriteAllBytes($dest,[Convert]::FromBase64String($entry.content))
    }
    Write-Text $rules $after
    Save-State @{schema=1;rulesBefore=$before;rulesAfter=$after;files=$fileRecords}
    Write-Output '已部署 Antigravity GEMINI.md 引用与 sec-forge。原提示词字节保留；未修改客户端二进制。新会话是否加载仍需客户端确认。'
} catch { Write-Error $_; exit 1 }

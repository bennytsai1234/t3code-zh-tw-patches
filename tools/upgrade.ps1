# 升級官方 Windows 桌面版並套用補丁；-Restore 換回升級前的程式與對話資料。
# 要在 T3 Code 以外的 PowerShell 視窗執行。此工具不會停止任何程序。
param(
  [string]$Build,
  [string]$Restore,
  [string]$InstallDir = "$env:LOCALAPPDATA\Programs\t3code",
  [string]$DataDir = (Join-Path $(if ($env:T3CODE_HOME) { $env:T3CODE_HOME } else { "$HOME\.t3" }) 'userdata'),
  [switch]$NoLaunch
)
$ErrorActionPreference = 'Stop'
$exeName = 'T3 Code (Beta).exe'
$database = 'statev2.sqlite', 'statev2.sqlite-wal', 'statev2.sqlite-shm'
$settings = 'settings.json', 'client-settings.json', 'desktop-settings.json', 'keybindings.json', 'keybindings-migrations', 'connection-catalog.json'

function Assert-Closed {
  $prefix = $InstallDir.TrimEnd('\') + '\'
  if (Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.Path -and $_.Path.StartsWith($prefix, [StringComparison]::OrdinalIgnoreCase) }) {
    throw '請先儲存工作並完全關閉 T3 Code (Beta)（包含系統匣圖示），再重新執行。目前沒有變更任何檔案。'
  }
}
function Copy-Tree([string]$From, [string]$To) {
  & robocopy.exe $From $To /MIR /MT:16 /R:2 /W:1 /NFL /NDL /NJH /NJS /NP | Out-Null
  if ($LASTEXITCODE -ge 8) { throw "複製失敗（robocopy $LASTEXITCODE）：$From" }
}
function Get-InstalledVersion { (Get-Item -LiteralPath (Join-Path $InstallDir $exeName)).VersionInfo.ProductVersion -replace '^(\d+\.\d+\.\d+).*', '$1' }
# 直接啟動會連上這個視窗的主控台，關掉視窗時 T3 Code 會跟著結束；交給檔案總管開啟，等同點捷徑。
function Start-T3Code { if (!$NoLaunch) { Start-Process -FilePath "$env:windir\explorer.exe" -ArgumentList "`"$(Join-Path $InstallDir $exeName)`"" } }

if ([bool]$Build -eq [bool]$Restore) { throw '請指定 -Build <builds\版本> 或 -Restore <備份資料夾>，擇一使用。' }
# 官方安裝中途失敗時程式資料夾可能已不存在，還原仍要能執行。
$InstallDir = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($InstallDir).TrimEnd('\')
$DataDir = (Resolve-Path -LiteralPath $DataDir).Path
if (!$Restore -and !(Test-Path -LiteralPath (Join-Path $InstallDir $exeName))) { throw '找不到已安裝的 T3 Code (Beta)。請使用 -InstallDir 指定安裝目錄。' }
Assert-Closed

if ($Restore) {
  $backup = (Resolve-Path -LiteralPath $Restore).Path
  if (!(Test-Path -LiteralPath (Join-Path $backup 'complete'))) { throw '這份備份不完整，未變更任何檔案。' }
  # 升級後的對話資料移到旁邊保留，不刪除。
  $aside = Join-Path $backup ('replaced-' + (Get-Date -Format yyyyMMddHHmmss))
  New-Item -ItemType Directory -Path $aside | Out-Null
  Write-Host '還原程式…'
  Copy-Tree (Join-Path $backup 'app') $InstallDir
  Write-Host '還原對話資料與設定…'
  foreach ($name in $database + $settings) {
    $current = Join-Path $DataDir $name
    if (Test-Path -LiteralPath $current) { Move-Item -LiteralPath $current -Destination $aside }
    $saved = Join-Path $backup "userdata\$name"
    if (Test-Path -LiteralPath $saved) { Copy-Item -LiteralPath $saved -Destination $current }
  }
  Write-Host "已換回 $(Get-InstalledVersion)。升級後的對話資料保留在 $aside"
  Start-T3Code
  return
}

$Build = (Resolve-Path -LiteralPath $Build).Path
$release = Join-Path $Build 'zh-release'
$manifest = Get-Content -LiteralPath (Join-Path $release 'patch-manifest.json') -Raw | ConvertFrom-Json
$version = $manifest.version
$installer = Join-Path $Build "dl\T3-Code-$version-x64.exe"
Write-Host "檢查 $version 的安裝檔與補丁…"
$listed = [regex]::Match((Get-Content -LiteralPath (Join-Path $Build 'dl\latest.yml') -Raw), 'url:\s*' + [regex]::Escape((Split-Path $installer -Leaf)) + '\s+sha512:\s*(\S+)').Groups[1].Value
$hex = (Get-FileHash -LiteralPath $installer -Algorithm SHA512).Hash
$bytes = [byte[]](0..($hex.Length / 2 - 1) | ForEach-Object { [Convert]::ToByte($hex.Substring($_ * 2, 2), 16) })
if (!$listed -or [Convert]::ToBase64String($bytes) -cne $listed) { throw '官方安裝檔校驗失敗，未變更任何檔案。' }
foreach ($name in 'app.asar', 'server.asar') {
  if ((Get-FileHash -LiteralPath (Join-Path $release $name) -Algorithm SHA256).Hash -ne $manifest.hashes.$name) { throw "補丁校驗失敗：$name。未變更任何檔案。" }
}

$old = Get-InstalledVersion
$saved = @($database + $settings | ForEach-Object { Join-Path $DataDir $_ } | Where-Object { Test-Path -LiteralPath $_ })
$appSize = (Get-ChildItem -LiteralPath $InstallDir -Recurse -File | Measure-Object Length -Sum).Sum
$need = $appSize + ($saved | Get-Item | Measure-Object Length -Sum).Sum
# 備份、安裝位置與安裝檔的暫存可能在不同磁碟；在同一顆時合併計算，每顆另留 2 GB。
$required = @{}
foreach ($use in @($Build, $need), @($InstallDir, $appSize), @([IO.Path]::GetTempPath(), (2 * $appSize))) {
  $required[(Split-Path $use[0] -Qualifier).TrimEnd(':').ToUpperInvariant()] += $use[1]
}
foreach ($name in $required.Keys) {
  $wanted = $required[$name] + 2GB
  if ((Get-PSDrive -Name $name).Free -lt $wanted) { throw ('{0} 槽空間不足，需要 {1:N1} GB。未變更任何檔案。' -f $name, ($wanted / 1GB)) }
}
$backup = Join-Path $Build "backup-$old-$(Get-Date -Format yyyyMMddHHmmss)"
Write-Host ('備份 {0} 的程式與對話資料（{1:N1} GB）…' -f $old, ($need / 1GB))
Copy-Tree $InstallDir (Join-Path $backup 'app')
New-Item -ItemType Directory -Path (Join-Path $backup 'userdata') -Force | Out-Null
foreach ($file in $saved) {
  Copy-Item -LiteralPath $file -Destination (Join-Path $backup 'userdata')
  if ((Get-Item -LiteralPath (Join-Path $backup "userdata\$(Split-Path $file -Leaf)")).Length -ne (Get-Item -LiteralPath $file).Length) { throw "備份不完整：$file。尚未升級。" }
}
Assert-Closed # 備份期間若重新開啟過，資料庫副本可能不一致。
New-Item -ItemType File -Path (Join-Path $backup 'complete') | Out-Null

try {
  if ($old -ne $version) {
    Write-Host "安裝官方 $version…"
    $setup = Start-Process -FilePath $installer -ArgumentList '/S' -Wait -PassThru
    if ($setup.ExitCode -ne 0) { throw "官方安裝檔回傳 $($setup.ExitCode)。" }
    if ((Get-InstalledVersion) -ne $version) { throw "官方安裝後的版本是 $(Get-InstalledVersion)，不是 $version。" }
  }
  & (Join-Path $PSScriptRoot 'install.ps1') -Src $release -InstallDir $InstallDir
} catch {
  Write-Host '升級沒有完成。要換回升級前的狀態，執行：'
  Write-Host "& '$PSCommandPath' -Restore '$backup'"
  throw
}
Write-Host "已從 $old 升級到 $version 並套用補丁。備份在 $backup"
Start-T3Code

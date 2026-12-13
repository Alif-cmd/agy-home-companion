param(
  [switch]$NoConfigEdit
)

$ErrorActionPreference = 'Stop'

$RepoRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$GeminiConfigDir = Join-Path $env:USERPROFILE '.gemini\config'
$PluginsDir = Join-Path $GeminiConfigDir 'plugins'
$TargetDir = Join-Path $PluginsDir 'agy-home-companion'
$ConfigFile = Join-Path $GeminiConfigDir 'config.json'

if (-not (Test-Path (Join-Path $RepoRoot 'plugin.json')) -or -not (Test-Path (Join-Path $RepoRoot 'sidecars\companion\main.mjs'))) {
  throw "Plugin files not found next to install.ps1. Run install.ps1 from the cloned agy-home-companion directory."
}

New-Item -ItemType Directory -Path (Join-Path $TargetDir 'sidecars\companion') -Force | Out-Null
Copy-Item (Join-Path $RepoRoot 'plugin.json') (Join-Path $TargetDir 'plugin.json') -Force
Copy-Item (Join-Path $RepoRoot 'sidecars\companion\*') (Join-Path $TargetDir 'sidecars\companion\') -Force

Write-Host "[agy-home-companion] Installed plugin files to: $TargetDir" -ForegroundColor Green

if (-not $NoConfigEdit) {
  New-Item -ItemType Directory -Path $GeminiConfigDir -Force | Out-Null

  $cfg = $null
  if (Test-Path $ConfigFile) {
    $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
    $backupPath = "$ConfigFile.bak-$stamp"
    Copy-Item $ConfigFile $backupPath -Force
    Write-Host "[agy-home-companion] Backed up config.json to: $backupPath" -ForegroundColor DarkGray
    $raw = Get-Content $ConfigFile -Raw -Encoding UTF8
    if ($raw -and $raw.Trim().Length -gt 0) {
      $cfg = $raw | ConvertFrom-Json
    }
  }

  if (-not $cfg) {
    $cfg = [PSCustomObject]@{}
  }
  if (-not ($cfg.PSObject.Properties.Name -contains 'plugins') -or -not $cfg.plugins) {
    $cfg | Add-Member -NotePropertyName 'plugins' -NotePropertyValue ([PSCustomObject]@{}) -Force
  }

  $pluginEntry = [PSCustomObject]@{
    enabled = $true
    path    = $TargetDir
  }
  $cfg.plugins | Add-Member -NotePropertyName 'agy-home-companion' -NotePropertyValue $pluginEntry -Force

  $json = $cfg | ConvertTo-Json -Depth 12
  $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
  [System.IO.File]::WriteAllText($ConfigFile, $json + "`n", $utf8NoBom)
  Write-Host "[agy-home-companion] Registered and enabled in: $ConfigFile" -ForegroundColor Green
}

Write-Host ""
Write-Host "Done! Reload or restart Antigravity to activate Home Companion." -ForegroundColor Cyan

param(
  [switch]$RemovePrefs
)

$ErrorActionPreference = 'Stop'

$GeminiConfigDir = Join-Path $env:USERPROFILE '.gemini\config'
$TargetDir = Join-Path $GeminiConfigDir 'plugins\agy-home-companion'
$ConfigFile = Join-Path $GeminiConfigDir 'config.json'
$PrefsDir = Join-Path $env:USERPROFILE '.gemini\antigravity\plugin_data\agy-home-companion'

if (Test-Path $TargetDir) {
  Remove-Item $TargetDir -Recurse -Force
  Write-Host "[agy-home-companion] Removed plugin folder: $TargetDir" -ForegroundColor Green
} else {
  Write-Host "[agy-home-companion] Plugin folder already absent." -ForegroundColor Yellow
}

if (Test-Path $ConfigFile) {
  $raw = Get-Content $ConfigFile -Raw -Encoding UTF8
  if ($raw -and $raw.Trim().Length -gt 0) {
    $cfg = $raw | ConvertFrom-Json
    if ($cfg.PSObject.Properties.Name -contains 'plugins' -and $cfg.plugins -and ($cfg.plugins.PSObject.Properties.Name -contains 'agy-home-companion')) {
      $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
      Copy-Item $ConfigFile "$ConfigFile.bak-$stamp" -Force
      $cfg.plugins.PSObject.Properties.Remove('agy-home-companion')
      $json = $cfg | ConvertTo-Json -Depth 12
      $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
      [System.IO.File]::WriteAllText($ConfigFile, $json + "`n", $utf8NoBom)
      Write-Host "[agy-home-companion] Removed entry from: $ConfigFile" -ForegroundColor Green
    }
  }
}

if ($RemovePrefs -and (Test-Path $PrefsDir)) {
  Remove-Item $PrefsDir -Recurse -Force
  Write-Host "[agy-home-companion] Removed saved preferences: $PrefsDir" -ForegroundColor Green
}

Write-Host ""
Write-Host "Uninstall complete. Restart Antigravity to clear any active UI." -ForegroundColor Cyan

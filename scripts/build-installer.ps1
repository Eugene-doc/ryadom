param(
 [string]$Version = '',
 [string]$Portable = '',
 [string]$Iscc = $(Join-Path $env:LOCALAPPDATA 'Programs\Inno Setup 6\ISCC.exe')
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
if (-not $Version) { $Version = (Get-Content (Join-Path $root 'package.json') -Raw | ConvertFrom-Json).version }
if (-not $Portable) { $Portable = Join-Path $root "dist\BesideBox-Windows-$Version.exe" }
if (-not (Test-Path -LiteralPath $Portable)) { throw "Portable EXE not found: $Portable" }
if (-not (Test-Path -LiteralPath $Iscc)) { throw "Inno Setup compiler not found: $Iscc" }
$dist = Join-Path $root 'dist'
$icon = Join-Path $root '.build\ryadom.ico'
$script = Join-Path $root 'installer\Ryadom.iss'
$setup = Join-Path $dist "BesideBox-Setup-$Version.exe"
Remove-Item -LiteralPath $setup -Force -ErrorAction SilentlyContinue
& $Iscc "/DMyVersion=$Version" "/DMyAppVersion=$Version" "/DMySource=$Portable" "/DMyIcon=$icon" "/DMyOutputDir=$dist" "/O$dist" $script
if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $setup)) { throw 'Inno Setup failed to build installer' }
Write-Host "Готово: $setup"

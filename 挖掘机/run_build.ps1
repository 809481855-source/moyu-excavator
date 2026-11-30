$ErrorActionPreference = "Stop"

# Get our own directory
$workDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$buildScript = Join-Path $workDir "build_world.py"

Write-Host "Working dir: $workDir"
Write-Host "Script: $buildScript"
if (-not (Test-Path $buildScript)) {
  Write-Host "FATAL: build_world.py not found!"
  exit 1
}

$pkgExe = "C:\Program Files\WindowsApps\BlenderFoundation.Blender_5.3.0.0_x64__ppwjx1n5r4v9t\Blender\blender.exe"
$userDir = "$env:LOCALAPPDATA\BlenderRunner"
New-Item -ItemType Directory -Force -Path $userDir | Out-Null

$localExe = Join-Path $userDir "blender.exe"
$pkgDir = Split-Path $pkgExe
$userBlendDir = Join-Path $userDir "Blender"

# Cache the entire install
if (-not (Test-Path $userBlendDir)) {
  Write-Host "[1/2] Copying Blender install to writable dir (first time)..."
  robocopy $pkgDir $userBlendDir /E /NFL /NDL /NJH /NJS /NC /NS
} else {
  Write-Host "[1/2] Using cached Blender install"
}
$localExe = Join-Path $userBlendDir "blender.exe"

# Run
$asciiScript = Join-Path $env:TEMP "build_world_final.py"
Copy-Item $buildScript $asciiScript -Force
$outDir = Join-Path $workDir "output"
New-Item -ItemType Directory -Force -Path $outDir | Out-Null

Write-Host "[2/2] Running Blender..."
Write-Host "  Exe : $localExe"
Write-Host "  Python: $asciiScript"
Write-Host "  Out : $outDir"
Write-Host ""

$sw = [System.Diagnostics.Stopwatch]::StartNew()
$proc = Start-Process -FilePath $localExe -ArgumentList @("--background", "--python", $asciiScript) -WorkingDirectory $outDir -PassThru
Write-Host "  PID: $($proc.Id)"

while (-not $proc.HasExited -and $sw.ElapsedMilliseconds -lt 600000) {
  Start-Sleep -Seconds 15
  $s = [math]::Round($sw.ElapsedMilliseconds/1000)
  Write-Host "  ${s}s ..."
}
$sw.Stop()

Write-Host ""
Write-Host "================================"
Write-Host "  DONE in $([math]::Round($sw.ElapsedMilliseconds/1000,1))s"
Write-Host "================================"
Write-Host ""
Get-ChildItem $outDir -File | Sort-Object LastWriteTime | ForEach-Object {
  $kb = [math]::Round($_.Length/1KB, 1)
  Write-Host "  $($_.Name.PadRight(40)) $kb KB"
}

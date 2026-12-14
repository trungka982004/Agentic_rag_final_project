# ==============================================================================
# ONE-CLICK SETUP & RUN SCRIPT FOR RENTED WINDOWS GPU VM (Paper 1 v7 Isolation)
# Fixes all prior VM pitfalls:
#   - Auto-installs Python 3.11, Git, Ollama (bypasses Windows Store python stub)
#   - Auto-locates source_code\Source even inside double-nested zip extracts
#   - Auto-extracts db_bundle.zip if db\vector_stores is missing
#   - Checks port 11434 before starting ollama serve (avoids bind conflicts)
#   - Runs 2-query smoke check first, then full 500-query resumable suite
#   - Packages output into benchmark_results_v7_rtx5080.zip
# ==============================================================================

$ErrorActionPreference = "Stop"

function Refresh-Path {
    $env:Path = [System.Environment]::GetEnvironmentVariable("Path", "Machine") + ";" + [System.Environment]::GetEnvironmentVariable("Path", "User")
}

function Find-RealPython {
    $candidates = @(
        "C:\Users\$env:USERNAME\AppData\Local\Programs\Python\Python311\python.exe",
        "C:\Program Files\Python311\python.exe",
        "C:\Python311\python.exe"
    )
    foreach ($c in $candidates) {
        if (Test-Path $c) { return $c }
    }
    $cmd = Get-Command python -ErrorAction SilentlyContinue
    if ($cmd -and $cmd.Source -notlike "*WindowsApps*") { return $cmd.Source }
    return $null
}

Write-Host "=== [1/7] Checking GPU, Git & Python 3.11 ===" -ForegroundColor Cyan
if (Get-Command nvidia-smi -ErrorAction SilentlyContinue) {
    nvidia-smi --query-gpu=name,memory.total,driver_version --format=csv,noheader
}

if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
    Write-Host "Installing Git..." -ForegroundColor Yellow
    winget install --id Git.Git -e --accept-package-agreements --accept-source-agreements
    Refresh-Path
}

$RealPython = Find-RealPython
if (-not $RealPython) {
    Write-Host "Installing Python 3.11 (bypassing Windows Store alias)..." -ForegroundColor Yellow
    winget install --id Python.Python.3.11 -e --accept-package-agreements --accept-source-agreements
    Refresh-Path
    $RealPython = Find-RealPython
}
if (-not $RealPython) {
    throw "Python 3.11 not found after install. Close and reopen PowerShell, then re-run."
}
Write-Host "Using Python: $RealPython" -ForegroundColor Green

Write-Host "=== [2/7] Locating source_code\Source ===" -ForegroundColor Cyan
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$SourceDir = Split-Path -Parent $ScriptDir
if (-not (Test-Path (Join-Path $SourceDir "test_cases.json"))) {
    $found = Get-ChildItem -Path (Get-Location) -Recurse -Filter "test_cases.json" -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($found) { $SourceDir = $found.DirectoryName }
}
Set-Location $SourceDir
Write-Host "Working directory: $SourceDir" -ForegroundColor Green

Write-Host "=== [3/7] Checking db_bundle.zip / ChromaDB ===" -ForegroundColor Cyan
if (-not (Test-Path "db\vector_stores")) {
    $zipCandidates = @(
        (Join-Path $SourceDir "db_bundle.zip"),
        (Join-Path (Split-Path -Parent (Split-Path -Parent $SourceDir)) "db_bundle.zip"),
        (Join-Path "$env:USERPROFILE\Downloads" "db_bundle.zip")
    )
    $dbZip = $zipCandidates | Where-Object { Test-Path $_ } | Select-Object -First 1
    if ($dbZip) {
        Write-Host "Extracting $dbZip into $SourceDir..." -ForegroundColor Yellow
        Expand-Archive -Path $dbZip -DestinationPath $SourceDir -Force
    } else {
        throw "Missing db\vector_stores and db_bundle.zip not found! Copy db_bundle.zip into $SourceDir or Downloads."
    }
}

Write-Host "=== [4/7] Creating venv & Installing Requirements ===" -ForegroundColor Cyan
if (-not (Test-Path "venv\Scripts\python.exe")) {
    & $RealPython -m venv venv
}
$VenvPy = Join-Path $SourceDir "venv\Scripts\python.exe"
$VenvPip = Join-Path $SourceDir "venv\Scripts\pip.exe"
& $VenvPy -m pip install --upgrade pip
& $VenvPip install -r requirements.txt
& $VenvPip install psutil

Write-Host "=== [5/7] Checking Ollama Server & Models ===" -ForegroundColor Cyan
function Find-OllamaExe {
    $cmd = Get-Command ollama -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }
    $candidates = @(
        "$env:LOCALAPPDATA\Programs\Ollama\ollama.exe",
        "$env:ProgramFiles\Ollama\ollama.exe",
        "${env:ProgramFiles(x86)}\Ollama\ollama.exe"
    )
    foreach ($c in $candidates) { if (Test-Path $c) { return $c } }
    $userMatch = Get-ChildItem -Path "C:\Users\*\AppData\Local\Programs\Ollama\ollama.exe" -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($userMatch) { return $userMatch.FullName }
    return $null
}

$OllamaExe = Find-OllamaExe
if (-not $OllamaExe) {
    Write-Host "Installing Ollama via official installer..." -ForegroundColor Yellow
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    $setupExe = Join-Path $env:TEMP "OllamaSetup.exe"
    if (-not (Test-Path $setupExe) -or ((Get-Item $setupExe).Length -lt 500MB)) {
        if (Get-Command curl.exe -ErrorAction SilentlyContinue) {
            curl.exe -fL --retry 3 -o $setupExe "https://ollama.com/download/OllamaSetup.exe"
            if ($LASTEXITCODE -ne 0) {
                curl.exe -fL --retry 3 -o $setupExe "https://github.com/ollama/ollama/releases/latest/download/OllamaSetup.exe"
            }
        } else {
            Invoke-WebRequest -Uri "https://github.com/ollama/ollama/releases/latest/download/OllamaSetup.exe" -OutFile $setupExe
        }
    } else {
        Write-Host "Using already downloaded $setupExe" -ForegroundColor Green
    }
    Start-Process -FilePath $setupExe -ArgumentList "/VERYSILENT", "/SUPPRESSMSGBOXES", "/NORESTART", "/CURRENTUSER" -Wait
    Start-Sleep -Seconds 3
    Refresh-Path
    $OllamaExe = Find-OllamaExe
}
if (-not $OllamaExe) {
    throw "Ollama installation failed. Please install from https://ollama.com/download and re-run."
}
$env:Path = "$(Split-Path -Parent $OllamaExe);" + $env:Path

try {
    Invoke-RestMethod -Uri "http://127.0.0.1:11434/api/tags" -Method Get -TimeoutSec 2 | Out-Null
    Write-Host "Ollama already listening on 127.0.0.1:11434 (skipping ollama serve)." -ForegroundColor Green
} catch {
    Write-Host "Starting ollama serve in background..." -ForegroundColor Yellow
    Start-Process -FilePath $OllamaExe -ArgumentList "serve" -WindowStyle Hidden
    Start-Sleep -Seconds 6
}

foreach ($m in @("bge-m3", "qwen2.5:7b", "llama3.1:8b")) {
    Write-Host "Pulling $m..." -ForegroundColor Cyan
    ollama pull $m
}
ollama list

Write-Host "=== [6/7] Running 2-Query Smoke Check ===" -ForegroundColor Cyan
& $VenvPy scripts\run_paper1_v7_isolation.py --limit 2 --modes proposed_full_5080
if ($LASTEXITCODE -ne 0) { throw "Smoke test failed!" }
Remove-Item -Path "benchmark_results\v7_isolation\raw_proposed_full_5080.jsonl" -ErrorAction SilentlyContinue
Remove-Item -Path "benchmark_results\v7_isolation\results_proposed_full_5080.csv" -ErrorAction SilentlyContinue

Write-Host "=== [7/7] Running Full 500-Query v7 Isolation Suite ===" -ForegroundColor Green
& $VenvPy scripts\run_paper1_v7_isolation.py

$OutZip = Join-Path (Split-Path -Parent (Split-Path -Parent $SourceDir)) "benchmark_results_v7_rtx5080.zip"
Compress-Archive -Path "benchmark_results\v7_isolation\*" -DestinationPath $OutZip -Force
Write-Host "=== DONE! Download this file back to your laptop: $OutZip ===" -ForegroundColor Green


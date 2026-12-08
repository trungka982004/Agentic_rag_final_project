# Full Turnkey Blank Windows VM Setup (NVIDIA check + Python + Ollama + Models + Benchmarks)
# Usage:
#   Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
#   .\source_code\Source\scripts\rtx5070_run_all.ps1

$ErrorActionPreference = "Stop"

function Refresh-SessionPath {
    $machinePath = [System.Environment]::GetEnvironmentVariable("Path", "Machine")
    $userPath = [System.Environment]::GetEnvironmentVariable("Path", "User")
    $env:Path = "$machinePath;$userPath"
}

Write-Host "=== 0. Checking NVIDIA GPU & Driver (nvidia-smi) ===" -ForegroundColor Cyan
$NvidiaSmi = Get-Command nvidia-smi -ErrorAction SilentlyContinue
if (-not $NvidiaSmi -and (Test-Path "C:\Windows\System32\nvidia-smi.exe")) {
    $NvidiaSmi = "C:\Windows\System32\nvidia-smi.exe"
}
if (-not $NvidiaSmi) {
    throw "nvidia-smi not found! Ensure the rented Windows VM has an NVIDIA GPU and driver installed."
}
& nvidia-smi
$GpuInfo = (& nvidia-smi --query-gpu=name,memory.total,driver_version --format=csv,noheader)
Write-Host "Detected GPU: $GpuInfo" -ForegroundColor Green

Write-Host "=== 1. Checking / Installing Python 3.11 ===" -ForegroundColor Cyan
$PythonCmd = Get-Command python -ErrorAction SilentlyContinue
if (-not $PythonCmd) {
    Write-Host "Python not found. Installing Python 3.11.9..." -ForegroundColor Yellow
    if (Get-Command winget -ErrorAction SilentlyContinue) {
        winget install --id Python.Python.3.11 -e --silent --accept-package-agreements --accept-source-agreements
    } else {
        $PyInstaller = Join-Path $env:TEMP "python-3.11.9-amd64.exe"
        Invoke-WebRequest -Uri "https://www.python.org/ftp/python/3.11.9/python-3.11.9-amd64.exe" -OutFile $PyInstaller -UseBasicParsing
        Start-Process -FilePath $PyInstaller -ArgumentList "/quiet InstallAllUsers=1 PrependPath=1 Include_test=0" -Wait
        Remove-Item $PyInstaller -Force -ErrorAction SilentlyContinue
    }
    Refresh-SessionPath
}
python --version

Write-Host "=== 2. Checking / Installing Ollama ===" -ForegroundColor Cyan
$OllamaCmd = Get-Command ollama -ErrorAction SilentlyContinue
if (-not $OllamaCmd) {
    $OllamaDefault = Join-Path $env:LOCALAPPDATA "Programs\Ollama\ollama.exe"
    if (-not (Test-Path $OllamaDefault)) {
        Write-Host "Ollama not found. Installing Ollama..." -ForegroundColor Yellow
        if (Get-Command winget -ErrorAction SilentlyContinue) {
            winget install --id Ollama.Ollama -e --silent --accept-package-agreements --accept-source-agreements
        } else {
            $OllamaInstaller = Join-Path $env:TEMP "OllamaSetup.exe"
            Invoke-WebRequest -Uri "https://ollama.com/download/OllamaSetup.exe" -OutFile $OllamaInstaller -UseBasicParsing
            Start-Process -FilePath $OllamaInstaller -ArgumentList "/SILENT" -Wait
            Remove-Item $OllamaInstaller -Force -ErrorAction SilentlyContinue
        }
        Refresh-SessionPath
    }
}
$OllamaExe = (Get-Command ollama -ErrorAction SilentlyContinue).Source
if (-not $OllamaExe) { $OllamaExe = Join-Path $env:LOCALAPPDATA "Programs\Ollama\ollama.exe" }
if (-not (Test-Path $OllamaExe)) { throw "Ollama installation failed or ollama.exe not found." }
& $OllamaExe --version

$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..\..\..")
$SourceRoot = Join-Path $RepoRoot "source_code\Source"
Set-Location $SourceRoot

Write-Host "=== 3. Creating venv & Installing Python Dependencies ===" -ForegroundColor Cyan
$PythonExe = Join-Path $SourceRoot "venv\Scripts\python.exe"
if (-not (Test-Path $PythonExe)) {
    python -m venv venv
    $PythonExe = Join-Path $SourceRoot "venv\Scripts\python.exe"
}
& $PythonExe -m pip install --upgrade pip
& $PythonExe -m pip install -r requirements.txt

Write-Host "=== 4. Starting Ollama Server & Pulling Required Models ===" -ForegroundColor Cyan
try {
    Invoke-WebRequest -Uri "http://127.0.0.1:11434/api/tags" -UseBasicParsing -TimeoutSec 2 | Out-Null
} catch {
    Write-Host "Starting ollama serve in background..." -ForegroundColor Yellow
    Start-Process -FilePath $OllamaExe -ArgumentList "serve" -WindowStyle Hidden
    for ($i = 0; $i -lt 30; $i++) {
        Start-Sleep -Seconds 1
        try {
            Invoke-WebRequest -Uri "http://127.0.0.1:11434/api/tags" -UseBasicParsing -TimeoutSec 2 | Out-Null
            break
        } catch {}
    }
}

& $OllamaExe pull qwen2.5:7b
& $OllamaExe pull llama3.1:8b
& $OllamaExe pull bge-m3

Write-Host "=== 5. Recording Hardware, Ollama & Git Metadata ===" -ForegroundColor Cyan
$MetaDir = Join-Path $SourceRoot "benchmark_results\ablations"
New-Item -ItemType Directory -Force -Path $MetaDir | Out-Null
$MetaFile = Join-Path $MetaDir "run_metadata.txt"

@(
    "Timestamp: $(Get-Date -Format o)"
    "GitCommit: $(git rev-parse HEAD)"
    "OllamaVersion: $(& $OllamaExe --version)"
    "GPU:"
    $GpuInfo
    "ModelDigests:"
    (& $OllamaExe list)
) | Out-File -FilePath $MetaFile -Encoding utf8

$env:DATABASE_URL = "sqlite:///./temp_bench.db"

Write-Host "=== 6. Running Paper 1 Prompt-Swap & Ablation Suite (4 x 500 queries) ===" -ForegroundColor Cyan
& $PythonExe "scripts\run_paper1_ablations.py"

Write-Host "=== 7. Running Paper 2 Studio Node & Memory GPU Eval ===" -ForegroundColor Cyan
& $PythonExe "scripts\run_paper2_gpu_eval.py"

Write-Host "=== ALL RTX 5070 BENCHMARKS COMPLETE ===" -ForegroundColor Green
Write-Host "Outputs saved in: $SourceRoot\benchmark_results\"

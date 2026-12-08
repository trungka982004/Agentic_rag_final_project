# Turnkey RTX 5070 Blank Windows VM Setup & Sequential Benchmark Runner
# Usage: .\source_code\Source\scripts\rtx5070_run_all.ps1

$ErrorActionPreference = "Stop"
$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..\..\..")
$SourceRoot = Join-Path $RepoRoot "source_code\Source"
Set-Location $SourceRoot

Write-Host "=== 1. Creating venv & Installing Python Dependencies ===" -ForegroundColor Cyan
$PythonExe = Join-Path $SourceRoot "venv\Scripts\python.exe"
if (-not (Test-Path $PythonExe)) {
    python -m venv venv
    $PythonExe = Join-Path $SourceRoot "venv\Scripts\python.exe"
}
& $PythonExe -m pip install --upgrade pip
& $PythonExe -m pip install -r requirements.txt

Write-Host "=== 2. Checking / Starting Ollama ===" -ForegroundColor Cyan
if (-not (Get-Command ollama -ErrorAction SilentlyContinue)) {
    throw "Ollama is not installed. Download and install from https://ollama.com/download then re-run."
}
try {
    Invoke-WebRequest -Uri "http://127.0.0.1:11434/api/tags" -UseBasicParsing -TimeoutSec 2 | Out-Null
} catch {
    Write-Host "Starting ollama serve in background..." -ForegroundColor Yellow
    Start-Process -FilePath "ollama" -ArgumentList "serve" -WindowStyle Hidden
    Start-Sleep -Seconds 5
}

Write-Host "=== 3. Pulling Required Ollama Models ===" -ForegroundColor Cyan
ollama pull qwen2.5:7b
ollama pull llama3.1:8b
ollama pull bge-m3

Write-Host "=== 4. Recording Hardware, Ollama & Git Metadata ===" -ForegroundColor Cyan
$MetaDir = Join-Path $SourceRoot "benchmark_results\ablations"
New-Item -ItemType Directory -Force -Path $MetaDir | Out-Null
$MetaFile = Join-Path $MetaDir "run_metadata.txt"

@(
    "Timestamp: $(Get-Date -Format o)"
    "GitCommit: $(git rev-parse HEAD)"
    "OllamaVersion: $(ollama --version)"
    "GPU:"
    (nvidia-smi --query-gpu=name,memory.total,driver_version --format=csv,noheader)
    "ModelDigests:"
    (ollama list)
) | Out-File -FilePath $MetaFile -Encoding utf8

$env:DATABASE_URL = "sqlite:///./temp_bench.db"

Write-Host "=== 5. Running Paper 1 Prompt-Swap & Ablation Suite (4 x 500 queries) ===" -ForegroundColor Cyan
& $PythonExe "scripts\run_paper1_ablations.py"

Write-Host "=== 6. Running Paper 2 Studio Node & Memory GPU Eval ===" -ForegroundColor Cyan
& $PythonExe "scripts\run_paper2_gpu_eval.py"

Write-Host "=== ALL RTX 5070 BENCHMARKS COMPLETE ===" -ForegroundColor Green
Write-Host "Outputs saved in: $SourceRoot\benchmark_results\"

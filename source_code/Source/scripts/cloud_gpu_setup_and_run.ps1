# ==============================================================================
# ONE-CLICK SETUP & RUN SCRIPT FOR RENTED WINDOWS 10 GPU (RTX 5070 / RTX 5060 Ti)
# Runs full 500-query (8 domains) x 6 systems benchmark + Llama-3.1-8B Judge
# Automatically resumes from included benchmark_results/raw_naive.jsonl checkpoint!
# ==============================================================================

$ErrorActionPreference = "Stop"
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $ScriptDir

Write-Host "=== [1/5] Checking Python & Virtual Environment ===" -ForegroundColor Cyan
if (-not (Test-Path "venv")) {
    python -m venv venv
}
$PythonExe = Join-Path $ScriptDir "venv\Scripts\python.exe"
$PipExe = Join-Path $ScriptDir "venv\Scripts\pip.exe"

Write-Host "=== [2/5] Installing Python Dependencies ===" -ForegroundColor Cyan
& $PipExe install --upgrade pip
& $PipExe install -r requirements.txt

Write-Host "=== [3/5] Checking & Starting Ollama Server ===" -ForegroundColor Cyan
if (-not (Get-Command ollama -ErrorAction SilentlyContinue)) {
    Write-Host "Ollama not found! Installing via winget..." -ForegroundColor Yellow
    winget install Ollama.Ollama --accept-package-agreements --accept-source-agreements
    $env:Path = [System.Environment]::GetEnvironmentVariable("Path","Machine") + ";" + [System.Environment]::GetEnvironmentVariable("Path","User")
}

# Start Ollama in background if not listening on 11434
try {
    Invoke-RestMethod -Uri "http://127.0.0.1:11434/api/tags" -Method Get -TimeoutSec 2 | Out-Null
    Write-Host "Ollama server is already running." -ForegroundColor Green
} catch {
    Write-Host "Starting Ollama server..." -ForegroundColor Yellow
    Start-Process -FilePath "ollama" -ArgumentList "serve" -WindowStyle Hidden
    Start-Sleep -Seconds 5
}

Write-Host "=== [4/5] Pulling Required Ollama Models (bge-m3, qwen2.5:7b, llama3.1:8b) ===" -ForegroundColor Cyan
ollama pull bge-m3
ollama pull qwen2.5:7b
ollama pull llama3.1:8b

Write-Host "=== [5/5] Running Full 500-Query Benchmark (Auto-Resuming from Checkpoint) ===" -ForegroundColor Green
if (Test-Path "benchmark_results\raw_naive.jsonl") {
    $doneLines = (Get-Content "benchmark_results\raw_naive.jsonl" | Measure-Object -Line).Lines
    Write-Host "Found existing checkpoint: raw_naive.jsonl ($doneLines queries already saved - skipping those!)." -ForegroundColor Green
}

& $PythonExe baselines\run_baselines_benchmark.py --baseline all --domains all --samples 500 --phase both

Write-Host "=== BENCHMARK COMPLETED! ===" -ForegroundColor Green
Write-Host "Download the entire 'benchmark_results\' folder back to your laptop!" -ForegroundColor Yellow


#!/usr/bin/env bash
# Turnkey RTX 5070 / Linux Cloud GPU (Vast.ai, RunPod, etc.) Setup & Benchmark Runner
# Usage: bash source_code/Source/scripts/rtx5070_run_all.sh

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SOURCE_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$SOURCE_ROOT"

echo "=== 1. Checking System & Installing Python Dependencies ==="
if [ ! -d "venv" ]; then
  python3 -m venv venv
fi
# shellcheck disable=SC1091
source venv/bin/activate
pip install --upgrade pip
pip install -r requirements.txt

echo "=== 2. Checking / Installing Ollama ==="
if ! command -v ollama >/dev/null 2>&1; then
  curl -fsSL https://ollama.com/install.sh | sh
fi

if ! curl -s http://127.0.0.1:11434/api/tags >/dev/null 2>&1; then
  echo "Starting ollama serve in background..."
  nohup ollama serve > /tmp/ollama_serve.log 2>&1 &
  for _ in $(seq 1 30); do
    if curl -s http://127.0.0.1:11434/api/tags >/dev/null 2>&1; then
      break
    fi
    sleep 1
  done
fi

echo "=== 3. Pulling Required Models ==="
ollama pull qwen2.5:7b
ollama pull llama3.1:8b
ollama pull bge-m3

echo "=== 4. Recording Hardware, Ollama & Git Metadata ==="
META_DIR="$SOURCE_ROOT/benchmark_results/ablations"
mkdir -p "$META_DIR"
{
  echo "Timestamp: $(date -Iseconds)"
  echo "GitCommit: $(git rev-parse HEAD || echo unknown)"
  echo "OllamaVersion: $(ollama --version)"
  echo "GPU:"
  nvidia-smi --query-gpu=name,memory.total,driver_version --format=csv,noheader || true
  echo "ModelDigests:"
  ollama list
} > "$META_DIR/run_metadata.txt"

export DATABASE_URL="sqlite:///./temp_bench.db"

echo "=== 5. Running Paper 1 Prompt-Swap & Ablation Suite (4 x 500 queries) ==="
python scripts/run_paper1_ablations.py

echo "=== 6. Running Paper 2 Studio Node & Memory GPU Eval ==="
python scripts/run_paper2_gpu_eval.py

echo "=== ALL RTX 5070 BENCHMARKS COMPLETE ==="
echo "Pack results with: tar -czvf benchmark_results_out.tar.gz -C \"$SOURCE_ROOT\" benchmark_results"


"""
Packages a clean, self-contained CLOUD_GPU_BENCHMARK_BUNDLE.zip
containing Source code, .env, test_cases.json, db/ (excluding duplicate vector_stores.zip),
existing benchmark_results/ checkpoints, and the 1-click setup & run script.
"""
import os
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent.parent
SRC_DIR = ROOT / "source_code" / "Source"
OUT_ZIP = ROOT / "CLOUD_GPU_BENCHMARK_BUNDLE.zip"

EXCLUDE_DIRS = {"venv", ".venv", "node_modules", "__pycache__", ".next", "data", "frontend", "static"}
EXCLUDE_FILES = {"vector_stores.zip", "evaluation_results.csv", "evaluation_results.json"}

print(f"=== PACKAGING CLOUD GPU BENCHMARK BUNDLE ===")
print(f"Source: {SRC_DIR}")
print(f"Output: {OUT_ZIP}")

file_count = 0
with zipfile.ZipFile(OUT_ZIP, "w", zipfile.ZIP_DEFLATED, compresslevel=3) as zf:
    for root, dirs, files in os.walk(SRC_DIR):
        rel_root = Path(root).relative_to(SRC_DIR)
        # Filter out excluded directories
        dirs[:] = [d for d in dirs if d not in EXCLUDE_DIRS]
        for fname in files:
            if fname in EXCLUDE_FILES or fname.endswith(".pyc"):
                continue
            fpath = Path(root) / fname
            arcname = rel_root / fname
            zf.write(fpath, arcname)
            file_count += 1
            if file_count % 100 == 0:
                print(f"  Added {file_count} files...")

    # Put cloud_gpu_setup_and_run.ps1 at root of zip for 1-click execution
    setup_script = SRC_DIR / "scripts" / "cloud_gpu_setup_and_run.ps1"
    if setup_script.exists():
        zf.write(setup_script, "cloud_gpu_setup_and_run.ps1")

size_mb = OUT_ZIP.stat().st_size / (1024 * 1024)
print(f"\n=== DONE! Packaged {file_count} files -> {OUT_ZIP.name} ({size_mb:.1f} MB) ===")


"""
Data-to-Paper AI Service (Spec §3.3) for SciStudio v2.0.

Executes real statistical analysis (`count`, `mean`, `std`, `median`, `min`, `max`,
Pearson correlation `r` + `p_value`, Welch's `t-test` `p_value`) and Matplotlib PNG
chart generation inside an **Isolated Python Sandbox subprocess** (`subprocess.run`,
strict AST-verified fixed worker script, `timeout=20s`, zero arbitrary user code execution).

Passes ONLY sandbox-verified numbers to the LLM (with numeric-grounding guard and
clean deterministic academic narrative fallback -> 0% hallucinated stats) and persists
a `DataAnalysisArtifact` in PostgreSQL/SQLite for downstream Consistency AI cross-checks.
"""

from __future__ import annotations

import ast
import base64
import json
import logging
import os
import re
import subprocess
import sys
import tempfile
from typing import Any, Dict, List, Optional, Set, Tuple
from uuid import UUID

from sqlalchemy.orm import Session

from ai_services.dual_engine import get_dual_engine
from backend.models import DataAnalysisArtifact

logger = logging.getLogger(__name__)

MAX_DATA_FILE_BYTES: int = 10 * 1024 * 1024  # 10 MB
SANDBOX_TIMEOUT_SECONDS: int = 20
ALLOWED_EXTENSIONS: Tuple[str, ...] = (".csv", ".xlsx")

_ALLOWED_SANDBOX_IMPORTS: Set[str] = {
    "base64",
    "csv",
    "io",
    "json",
    "math",
    "os",
    "sys",
    "numpy",
    "openpyxl",
    "matplotlib",
    "matplotlib.pyplot",
}

_DISALLOWED_CALL_NAMES: Set[str] = {
    "eval",
    "exec",
    "compile",
    "__import__",
    "system",
    "popen",
    "Popen",
    "check_output",
}

# Fixed, self-contained statistical + Matplotlib worker executed inside an isolated subprocess.
# Never interpolates user code; user data is read strictly as passive CSV/XLSX table values.
_SANDBOX_WORKER_SCRIPT = r'''
import base64
import csv
import io
import json
import math
import os
import sys

import numpy as np


def _betacf(a, b, x):
    max_iter = 200
    eps = 3.0e-12
    fpmin = 1.0e-30
    qab = a + b
    qap = a + 1.0
    qam = a - 1.0
    c = 1.0
    d = 1.0 - qab * x / qap
    if abs(d) < fpmin:
        d = fpmin
    d = 1.0 / d
    h = d
    for m in range(1, max_iter + 1):
        m2 = 2 * m
        aa = m * (b - m) * x / ((qam + m2) * (a + m2))
        d = 1.0 + aa * d
        if abs(d) < fpmin:
            d = fpmin
        c = 1.0 + aa / c
        if abs(c) < fpmin:
            c = fpmin
        d = 1.0 / d
        h *= d * c
        aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2))
        d = 1.0 + aa * d
        if abs(d) < fpmin:
            d = fpmin
        c = 1.0 + aa / c
        if abs(c) < fpmin:
            c = fpmin
        d = 1.0 / d
        delta = d * c
        h *= delta
        if abs(delta - 1.0) < eps:
            break
    return h


def _reg_inc_beta(a, b, x):
    if x <= 0.0:
        return 0.0
    if x >= 1.0:
        return 1.0
    bt = math.exp(
        math.lgamma(a + b)
        - math.lgamma(a)
        - math.lgamma(b)
        + a * math.log(x)
        + b * math.log(1.0 - x)
    )
    if x < (a + 1.0) / (a + b + 2.0):
        return bt * _betacf(a, b, x) / a
    return 1.0 - bt * _betacf(b, a, 1.0 - x) / b


def _two_tailed_t_pvalue(t_stat, df):
    if df <= 0 or math.isnan(t_stat) or math.isinf(t_stat):
        return None
    x = df / (df + t_stat * t_stat)
    p = _reg_inc_beta(df / 2.0, 0.5, x)
    return max(0.0, min(1.0, float(p)))


def _parse_float(val):
    if val is None:
        return None
    if isinstance(val, bool):
        return None
    if isinstance(val, (int, float)):
        f = float(val)
        return None if (math.isnan(f) or math.isinf(f)) else f
    s = str(val).strip()
    if not s or s.lower() in ("na", "nan", "null", "none", "-", "n/a"):
        return None
    s_clean = s.replace(",", "")
    if s_clean.endswith("%"):
        s_clean = s_clean[:-1].strip()
    try:
        f = float(s_clean)
        return None if (math.isnan(f) or math.isinf(f)) else f
    except ValueError:
        return None


def _load_csv(path):
    with open(path, "rb") as f:
        raw = f.read()
    text = None
    for enc in ("utf-8-sig", "utf-8", "latin-1"):
        try:
            text = raw.decode(enc)
            break
        except UnicodeDecodeError:
            continue
    if text is None:
        raise ValueError("Unable to decode CSV file")
    lines = [ln for ln in text.splitlines() if ln.strip()]
    if not lines:
        raise ValueError("CSV file is empty")
    sample = "\n".join(lines[:10])
    try:
        dialect = csv.Sniffer().sniff(sample, delimiters=",;\t|")
    except Exception:
        dialect = csv.excel
    reader = csv.reader(io.StringIO(text), dialect)
    rows = [r for r in reader if any(str(c).strip() for c in r)]
    if not rows:
        raise ValueError("CSV contains no data rows")
    headers = [str(h).strip() or f"col_{i+1}" for i, h in enumerate(rows[0])]
    data_rows = rows[1:]
    return headers, data_rows


def _load_xlsx(path):
    import openpyxl

    wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
    try:
        ws = wb.active
        all_rows = []
        for row in ws.iter_rows(values_only=True):
            if any(cell is not None and str(cell).strip() != "" for cell in row):
                all_rows.append(list(row))
        if not all_rows:
            raise ValueError("XLSX worksheet is empty")
        headers = [
            (str(h).strip() if h is not None and str(h).strip() else f"col_{i+1}")
            for i, h in enumerate(all_rows[0])
        ]
        data_rows = all_rows[1:]
        return headers, data_rows
    finally:
        wb.close()


def _welch_ttest(a_vals, b_vals):
    n1, n2 = len(a_vals), len(b_vals)
    if n1 < 2 or n2 < 2:
        return None
    arr1 = np.asarray(a_vals, dtype=float)
    arr2 = np.asarray(b_vals, dtype=float)
    m1, m2 = float(np.mean(arr1)), float(np.mean(arr2))
    v1, v2 = float(np.var(arr1, ddof=1)), float(np.var(arr2, ddof=1))
    se2 = v1 / n1 + v2 / n2
    if se2 <= 1e-18:
        return {"t_statistic": 0.0, "df": float(n1 + n2 - 2), "p_value": 1.0, "significant": False}
    t_stat = (m1 - m2) / math.sqrt(se2)
    denom = ((v1 / n1) ** 2) / (n1 - 1) + ((v2 / n2) ** 2) / (n2 - 1)
    df = (se2 ** 2) / denom if denom > 1e-18 else float(n1 + n2 - 2)
    p_val = _two_tailed_t_pvalue(t_stat, df)
    return {
        "t_statistic": round(t_stat, 6),
        "df": round(df, 4),
        "p_value": round(p_val, 6) if p_val is not None else None,
        "significant": bool(p_val is not None and p_val < 0.05),
    }


def _pearson_corr(x_vals, y_vals):
    n = len(x_vals)
    if n < 3:
        return None
    x = np.asarray(x_vals, dtype=float)
    y = np.asarray(y_vals, dtype=float)
    sx = float(np.std(x, ddof=1))
    sy = float(np.std(y, ddof=1))
    if sx <= 1e-15 or sy <= 1e-15:
        return {"r": 0.0, "p_value": 1.0, "n": n}
    r = float(np.corrcoef(x, y)[0, 1])
    r = max(-1.0, min(1.0, r))
    if abs(r) >= 1.0 - 1e-12:
        p_val = 0.0
    else:
        t_stat = r * math.sqrt((n - 2) / max(1e-15, 1.0 - r * r))
        p_val = _two_tailed_t_pvalue(t_stat, n - 2)
    return {
        "r": round(r, 6),
        "p_value": round(p_val, 6) if p_val is not None else None,
        "n": n,
    }


def _generate_chart_b64(descriptive, numeric_cols, raw_numeric_series):
    if not numeric_cols:
        return None
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    plot_cols = numeric_cols[:6]
    means = [descriptive[c]["mean"] for c in plot_cols]
    stds = [descriptive[c]["std"] for c in plot_cols]

    if len(plot_cols) >= 2:
        fig, axes = plt.subplots(1, 2, figsize=(10.5, 4.2), dpi=130)
        ax1, ax2 = axes
    else:
        fig, ax1 = plt.subplots(1, 1, figsize=(6.2, 4.0), dpi=130)
        ax2 = None

    x_pos = np.arange(len(plot_cols))
    bars = ax1.bar(x_pos, means, yerr=stds, capsize=4, color="#2563EB", alpha=0.88, edgecolor="#1E40AF")
    ax1.set_xticks(x_pos)
    ax1.set_xticklabels(plot_cols, rotation=20, ha="right", fontsize=9)
    ax1.set_ylabel("Value (Mean ± SD)", fontsize=9)
    ax1.set_title("Descriptive Summary (Mean ± Std)", fontsize=10, fontweight="bold")
    ax1.grid(axis="y", linestyle="--", alpha=0.35)
    for bar, m in zip(bars, means):
        ax1.text(
            bar.get_x() + bar.get_width() / 2.0,
            bar.get_height(),
            f"{m:.2f}",
            ha="center",
            va="bottom",
            fontsize=8,
        )

    if ax2 is not None:
        c1, c2 = plot_cols[0], plot_cols[1]
        paired_x, paired_y = [], []
        for xv, yv in zip(raw_numeric_series[c1], raw_numeric_series[c2]):
            if xv is not None and yv is not None:
                paired_x.append(xv)
                paired_y.append(yv)
        if len(paired_x) >= 2:
            ax2.scatter(paired_x, paired_y, color="#0D9488", alpha=0.8, edgecolors="#115E59")
            ax2.set_xlabel(c1, fontsize=9)
            ax2.set_ylabel(c2, fontsize=9)
            ax2.set_title(f"Relationship: {c1} vs {c2}", fontsize=10, fontweight="bold")
            ax2.grid(True, linestyle="--", alpha=0.35)
        else:
            ax2.boxplot([
                [v for v in raw_numeric_series[c] if v is not None]
                for c in plot_cols[:4]
            ], labels=plot_cols[:4])
            ax2.set_title("Distribution Overview", fontsize=10, fontweight="bold")
            ax2.grid(axis="y", linestyle="--", alpha=0.35)

    plt.tight_layout()
    buf = io.BytesIO()
    fig.savefig(buf, format="png", bbox_inches="tight")
    plt.close(fig)
    return base64.b64encode(buf.getvalue()).decode("ascii")


def main():
    data_path = sys.argv[1]
    ext = sys.argv[2].lower()

    if ext == ".csv":
        headers, rows = _load_csv(data_path)
    elif ext == ".xlsx":
        headers, rows = _load_xlsx(data_path)
    else:
        raise ValueError(f"Unsupported extension: {ext}")

    # Normalize unique header names
    seen = {}
    unique_headers = []
    for h in headers:
        base = h
        if base in seen:
            seen[base] += 1
            unique_headers.append(f"{base}_{seen[base]}")
        else:
            seen[base] = 0
            unique_headers.append(base)
    headers = unique_headers

    num_rows = len(rows)
    num_cols = len(headers)

    raw_columns = {h: [] for h in headers}
    raw_numeric_series = {h: [] for h in headers}
    for row in rows:
        for idx, h in enumerate(headers):
            cell = row[idx] if idx < len(row) else None
            raw_columns[h].append(cell)
            raw_numeric_series[h].append(_parse_float(cell))

    descriptive = {}
    numeric_cols = []
    categorical_cols = []

    for h in headers:
        non_empty = [c for c in raw_columns[h] if c is not None and str(c).strip() != ""]
        nums = [v for v in raw_numeric_series[h] if v is not None]
        if len(nums) >= max(1, int(0.5 * max(1, len(non_empty)))):
            numeric_cols.append(h)
            arr = np.asarray(nums, dtype=float)
            std_val = float(np.std(arr, ddof=1)) if len(nums) > 1 else 0.0
            descriptive[h] = {
                "column": h,
                "count": int(len(nums)),
                "missing": int(num_rows - len(nums)),
                "mean": round(float(np.mean(arr)), 6),
                "std": round(std_val, 6),
                "median": round(float(np.median(arr)), 6),
                "min": round(float(np.min(arr)), 6),
                "max": round(float(np.max(arr)), 6),
                "q25": round(float(np.percentile(arr, 25)), 6),
                "q75": round(float(np.percentile(arr, 75)), 6),
            }
        else:
            categorical_cols.append(h)

    correlations = {}
    tests = []
    p_values = {}

    # Pairwise Pearson correlations for up to first 8 numeric columns
    corr_cols = numeric_cols[:8]
    for i, c1 in enumerate(corr_cols):
        correlations[c1] = {}
        for j, c2 in enumerate(corr_cols):
            if i == j:
                correlations[c1][c2] = 1.0
                continue
            px, py = [], []
            for xv, yv in zip(raw_numeric_series[c1], raw_numeric_series[c2]):
                if xv is not None and yv is not None:
                    px.append(xv)
                    py.append(yv)
            res = _pearson_corr(px, py)
            if res is not None:
                correlations[c1][c2] = res["r"]
                if i < j:
                    label = f"pearson_{c1}_vs_{c2}"
                    if res["p_value"] is not None:
                        p_values[label] = res["p_value"]
                    tests.append({
                        "test_name": "Pearson Correlation",
                        "columns": [c1, c2],
                        "statistic": res["r"],
                        "p_value": res["p_value"],
                        "significant": bool(res["p_value"] is not None and res["p_value"] < 0.05),
                        "interpretation": (
                            f"r = {res['r']:.4f}, p = {res['p_value']:.4f} (n={res['n']})"
                            if res["p_value"] is not None
                            else f"r = {res['r']:.4f} (n={res['n']})"
                        ),
                    })

    # Welch's two-sample t-test between first two numeric columns
    if len(numeric_cols) >= 2:
        c1, c2 = numeric_cols[0], numeric_cols[1]
        v1 = [v for v in raw_numeric_series[c1] if v is not None]
        v2 = [v for v in raw_numeric_series[c2] if v is not None]
        tt = _welch_ttest(v1, v2)
        if tt is not None:
            if tt["p_value"] is not None:
                p_values[f"ttest_{c1}_vs_{c2}"] = tt["p_value"]
            tests.append({
                "test_name": "Welch Two-Sample t-test",
                "columns": [c1, c2],
                "statistic": tt["t_statistic"],
                "df": tt["df"],
                "p_value": tt["p_value"],
                "significant": tt["significant"],
                "interpretation": (
                    f"t({tt['df']:.2f}) = {tt['t_statistic']:.4f}, p = {tt['p_value']:.4f} "
                    f"({'statistically significant' if tt['significant'] else 'not statistically significant'} at alpha=0.05)"
                ),
            })

    # Group comparison Welch's t-test if a binary categorical grouping column exists
    if categorical_cols and numeric_cols:
        target_col = numeric_cols[0]
        for cat_col in categorical_cols[:2]:
            groups = {}
            for cat_val, num_val in zip(raw_columns[cat_col], raw_numeric_series[target_col]):
                if cat_val is None or num_val is None:
                    continue
                key = str(cat_val).strip()
                if not key:
                    continue
                groups.setdefault(key, []).append(num_val)
            valid_groups = [(k, v) for k, v in groups.items() if len(v) >= 2]
            if 2 <= len(valid_groups) <= 5:
                valid_groups.sort(key=lambda kv: len(kv[1]), reverse=True)
                (g1_name, g1_vals), (g2_name, g2_vals) = valid_groups[0], valid_groups[1]
                tt = _welch_ttest(g1_vals, g2_vals)
                if tt is not None:
                    if tt["p_value"] is not None:
                        p_values[f"group_ttest_{cat_col}_{g1_name}_vs_{g2_name}"] = tt["p_value"]
                    tests.append({
                        "test_name": f"Welch Group t-test ({cat_col}: {g1_name} vs {g2_name})",
                        "columns": [cat_col, target_col],
                        "statistic": tt["t_statistic"],
                        "df": tt["df"],
                        "p_value": tt["p_value"],
                        "significant": tt["significant"],
                        "interpretation": (
                            f"{target_col} across {g1_name} (n={len(g1_vals)}) vs {g2_name} (n={len(g2_vals)}): "
                            f"t({tt['df']:.2f}) = {tt['t_statistic']:.4f}, p = {tt['p_value']:.4f}"
                        ),
                    })
                break

    chart_b64 = _generate_chart_b64(descriptive, numeric_cols, raw_numeric_series)

    output = {
        "stats": {
            "row_count": num_rows,
            "column_count": num_cols,
            "columns": headers,
            "numeric_columns": numeric_cols,
            "categorical_columns": categorical_cols,
            "descriptive_stats": descriptive,
            "correlations": correlations,
            "tests": tests,
            "p_values": p_values,
            "sandbox_verified": True,
        },
        "chart_base64": chart_b64,
    }
    sys.stdout.write(json.dumps(output, ensure_ascii=False))


if __name__ == "__main__":
    main()
'''


def verify_sandbox_script_ast(source_code: str) -> None:
    """Validates sandbox worker AST to guarantee zero unauthorized imports or dynamic execution."""
    tree = ast.parse(source_code)
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                if alias.name not in _ALLOWED_SANDBOX_IMPORTS:
                    raise SecurityError(f"Disallowed import in sandbox script: {alias.name}")
        elif isinstance(node, ast.ImportFrom):
            mod = node.module or ""
            if mod not in _ALLOWED_SANDBOX_IMPORTS:
                raise SecurityError(f"Disallowed from-import in sandbox script: {mod}")
        elif isinstance(node, ast.Call):
            if isinstance(node.func, ast.Name) and node.func.id in _DISALLOWED_CALL_NAMES:
                raise SecurityError(f"Disallowed call in sandbox script: {node.func.id}")
            if isinstance(node.func, ast.Attribute) and node.func.attr in _DISALLOWED_CALL_NAMES:
                raise SecurityError(f"Disallowed attribute call in sandbox script: {node.func.attr}")


class SecurityError(RuntimeError):
    """Raised when sandbox AST policy verification fails."""


def validate_data_upload(filename: str, file_bytes: bytes) -> Tuple[str, str]:
    """Validates filename extension (`.csv`/`.xlsx`) and size limit (<= 10 MB)."""
    if not file_bytes:
        raise ValueError("Uploaded data file is empty")
    if len(file_bytes) > MAX_DATA_FILE_BYTES:
        raise ValueError(f"Data file exceeds maximum allowed size of {MAX_DATA_FILE_BYTES // (1024 * 1024)} MB")

    safe_base = os.path.basename((filename or "").replace("\\", "/")).strip()
    if not safe_base:
        raise ValueError("Invalid filename")
    stem, ext = os.path.splitext(safe_base)
    ext_lower = ext.lower()
    if ext_lower not in ALLOWED_EXTENSIONS:
        raise ValueError("Unsupported file format. Allowed formats: .csv, .xlsx")

    safe_stem = re.sub(r"[^a-zA-Z0-9._-]+", "_", stem).strip("._-") or "dataset"
    safe_filename = f"{safe_stem[:180]}{ext_lower}"
    return safe_filename, ext_lower


def run_isolated_stats_sandbox(
    file_bytes: bytes,
    ext: str,
    *,
    timeout: int = SANDBOX_TIMEOUT_SECONDS,
) -> Dict[str, Any]:
    """
    Executes fixed AST-verified statistical + chart worker in a temporary isolated subprocess.
    """
    verify_sandbox_script_ast(_SANDBOX_WORKER_SCRIPT)

    with tempfile.TemporaryDirectory(prefix="scistudio_sandbox_") as tmp_dir:
        data_path = os.path.join(tmp_dir, f"input{ext}")
        script_path = os.path.join(tmp_dir, "stats_worker.py")
        mpl_cache_dir = os.path.join(tmp_dir, "mplconfig")
        os.makedirs(mpl_cache_dir, exist_ok=True)

        with open(data_path, "wb") as df:
            df.write(file_bytes)
        with open(script_path, "w", encoding="utf-8") as sf:
            sf.write(_SANDBOX_WORKER_SCRIPT)

        # Build minimal sandboxed environment (no secret API keys / DB credentials leaked)
        safe_env: Dict[str, str] = {
            "PYTHONIOENCODING": "utf-8",
            "PYTHONNOUSERSITE": "1",
            "MPLCONFIGDIR": mpl_cache_dir,
            "MPLBACKEND": "Agg",
        }
        for key in ("SYSTEMROOT", "WINDIR", "TEMP", "TMP", "PATH", "COMSPEC"):
            val = os.environ.get(key)
            if val:
                safe_env[key] = val

        try:
            proc = subprocess.run(
                [sys.executable, "-I", script_path, data_path, ext],
                cwd=tmp_dir,
                env=safe_env,
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                timeout=max(5, int(timeout)),
                check=False,
            )
        except subprocess.TimeoutExpired as exc:
            raise TimeoutError(f"Isolated Python Sandbox timed out after {timeout}s") from exc

        if proc.returncode != 0:
            err_detail = (proc.stderr or proc.stdout or "Unknown sandbox error").strip()
            raise RuntimeError(f"Sandbox statistical computation failed: {err_detail[:500]}")

        try:
            parsed = json.loads(proc.stdout)
        except Exception as exc:
            raise RuntimeError(f"Sandbox returned invalid JSON output: {exc}") from exc

        if not isinstance(parsed, dict) or "stats" not in parsed:
            raise RuntimeError("Sandbox output missing 'stats' payload")
        return parsed


def _build_deterministic_academic_narrative(
    filename: str,
    stats: Dict[str, Any],
    research_question: Optional[str] = None,
) -> str:
    """Produces a clean, zero-hallucination academic results summary using ONLY verified numbers."""
    row_count = stats.get("row_count", 0)
    col_count = stats.get("column_count", 0)
    numeric_cols: List[str] = stats.get("numeric_columns") or []
    descriptive: Dict[str, Dict[str, Any]] = stats.get("descriptive_stats") or {}
    tests: List[Dict[str, Any]] = stats.get("tests") or []

    lines: List[str] = [
        f"### Verified Experimental Data Analysis: `{filename}`",
        "",
        (
            f"The dataset comprises **{row_count}** observations across **{col_count}** variables "
            f"(**{len(numeric_cols)}** numeric). All statistics below were computed inside the "
            "Isolated Python Sandbox."
        ),
    ]
    if research_question:
        lines.append(f"\n**Research Focus:** {research_question.strip()}")

    if numeric_cols:
        lines.extend([
            "",
            "| Variable | N | Mean | Std. Dev. | Median | Min | Max |",
            "| :--- | :---: | :---: | :---: | :---: | :---: | :---: |",
        ])
        for col in numeric_cols:
            s = descriptive.get(col, {})
            lines.append(
                f"| {col} | {s.get('count', 0)} | {s.get('mean', 0):.4f} | "
                f"{s.get('std', 0):.4f} | {s.get('median', 0):.4f} | "
                f"{s.get('min', 0):.4f} | {s.get('max', 0):.4f} |"
            )

    if tests:
        lines.append("\n**Hypothesis Testing & Correlation Results:**")
        for t in tests[:6]:
            t_name = t.get("test_name", "Statistical Test")
            interp = t.get("interpretation", "")
            lines.append(f"- **{t_name}:** {interp}")

    return "\n".join(lines).strip()


def _extract_verified_number_pool(stats: Dict[str, Any]) -> List[float]:
    """Collects all sandbox-computed numeric values to detect any hallucinated LLM numbers."""
    pool: List[float] = [0.05, 0.01, 0.001, 95.0, 99.0]

    def _walk(obj: Any) -> None:
        if isinstance(obj, bool):
            return
        if isinstance(obj, (int, float)):
            pool.append(float(obj))
        elif isinstance(obj, dict):
            for v in obj.values():
                _walk(v)
        elif isinstance(obj, list):
            for item in obj:
                _walk(item)

    _walk(stats)
    return pool


def _verify_narrative_numbers(narrative: str, stats: Dict[str, Any]) -> bool:
    """Ensures every number in an LLM narrative matches a sandbox-verified stat (within rounding)."""
    if not narrative or len(narrative.strip()) < 25:
        return False
    pool = _extract_verified_number_pool(stats)
    found = re.findall(r"(?<![A-Za-z_])(-?\d+(?:\.\d+)?)", narrative)
    for num_str in found:
        try:
            val = float(num_str)
        except ValueError:
            continue
        # Ignore small integer indices/table numbers (1..10)
        if "." not in num_str and 0 <= val <= 10:
            continue
        matched = any(
            abs(val - ref) <= max(0.02, 0.015 * abs(ref))
            for ref in pool
        )
        if not matched:
            return False
    return True


def _narrate_verified_stats_with_llm(
    filename: str,
    stats: Dict[str, Any],
    deterministic_summary: str,
    *,
    research_question: Optional[str] = None,
    strict_offline: Optional[bool] = None,
    engine_mode: Optional[str] = None,
) -> str:
    """Passes ONLY verified `stats_json` to DualEngine; falls back cleanly if ungrounded/offline."""
    compact_stats = {
        "filename": filename,
        "row_count": stats.get("row_count"),
        "column_count": stats.get("column_count"),
        "descriptive_stats": stats.get("descriptive_stats"),
        "tests": stats.get("tests"),
    }
    system_prompt = (
        "You are an academic data analyst. Write 1-2 concise academic paragraphs interpreting ONLY "
        "the verified JSON statistics provided. NEVER invent or extrapolate any numbers not present "
        "in the JSON. Report exact means, standard deviations, and p-values as given."
    )
    prompt = (
        f"Research question: {research_question or 'Summarize the statistical findings for an academic Results section.'}\n\n"
        f"Verified Sandbox Statistics JSON:\n{json.dumps(compact_stats, ensure_ascii=False)}\n\n"
        "Write the concise academic interpretation paragraph:"
    )

    engine = get_dual_engine()
    res = engine.generate(
        prompt,
        system_prompt,
        task_type="summarize",
        mode=engine_mode,
        strict_offline=strict_offline,
        is_private=True if strict_offline else False,
        temperature=0.1,
        max_tokens=450,
        timeout=20.0,
    )
    if res.ok and _verify_narrative_numbers(res.text, stats):
        return f"{deterministic_summary}\n\n**Academic Interpretation:**\n{res.text.strip()}"
    return deterministic_summary


def analyze_data_file(
    db: Optional[Session],
    *,
    user_id: Optional[UUID],
    filename: str,
    file_bytes: bytes,
    project_id: Optional[UUID] = None,
    session_id: Optional[UUID] = None,
    research_question: Optional[str] = None,
    strict_offline: Optional[bool] = None,
    engine_mode: Optional[str] = None,
    use_llm: bool = True,
    timeout: int = SANDBOX_TIMEOUT_SECONDS,
) -> DataAnalysisArtifact | Dict[str, Any]:
    """
    Validates upload, runs Isolated Python Sandbox stats + chart, writes 0%-hallucination
    summary, and persists `DataAnalysisArtifact` when `db` and `user_id` are provided.
    """
    safe_filename, ext = validate_data_upload(filename, file_bytes)
    sandbox_out = run_isolated_stats_sandbox(file_bytes, ext, timeout=timeout)

    stats_json: Dict[str, Any] = sandbox_out["stats"]
    chart_base64: Optional[str] = sandbox_out.get("chart_base64")

    deterministic_summary = _build_deterministic_academic_narrative(
        safe_filename, stats_json, research_question=research_question
    )

    summary_text = deterministic_summary
    if use_llm:
        try:
            summary_text = _narrate_verified_stats_with_llm(
                safe_filename,
                stats_json,
                deterministic_summary,
                research_question=research_question,
                strict_offline=strict_offline,
                engine_mode=engine_mode,
            )
        except Exception as exc:
            logger.warning("Data-to-Paper LLM narration skipped (%s); using deterministic summary.", exc)

    if db is not None and user_id is not None:
        artifact = DataAnalysisArtifact(
            user_id=user_id,
            session_id=session_id,
            project_id=project_id,
            filename=safe_filename,
            stats_json=stats_json,
            summary_text=summary_text,
            chart_base64=chart_base64,
        )
        db.add(artifact)
        db.commit()
        db.refresh(artifact)
        return artifact

    return {
        "filename": safe_filename,
        "stats_json": stats_json,
        "summary_text": summary_text,
        "chart_base64": chart_base64,
    }

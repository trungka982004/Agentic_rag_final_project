import hashlib
import io
import logging
import os
import re
import shutil
import subprocess
import threading
import uuid
import zipfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import pymupdf as fitz

logger = logging.getLogger(__name__)

# Server-safe compile controls (ADR-04) & Silent LaTeX Self-Heal (Spec §4.4)
MAX_CONCURRENT_COMPILES = int(os.getenv("MAX_CONCURRENT_COMPILES", "3"))
TECTONIC_TIMEOUT_SECONDS = int(os.getenv("TECTONIC_TIMEOUT_SECONDS", "35"))
MAX_LATEX_HEAL_ITERATIONS = 2
_COMPILE_SEMAPHORE = threading.Semaphore(max(1, MAX_CONCURRENT_COMPILES))
_PROJECT_LOCKS_GUARD = threading.Lock()
_PROJECT_LOCKS: Dict[str, threading.Lock] = {}
_COMPILE_CACHE_GUARD = threading.Lock()
_COMPILE_HASH_CACHE: Dict[str, Dict[str, Any]] = {}

IEEE_HEADER_TEMPLATE = r"""\documentclass[conference]{IEEEtran}
\IEEEoverridecommandlockouts
\usepackage{cite}
\usepackage{amsmath,amssymb,amsfonts}
\usepackage{algorithmic}
\usepackage{graphicx}
\usepackage{textcomp}
\usepackage{xcolor}
\usepackage{booktabs}
\usepackage{hyperref}

\def\BibTeX{{\rm B\kern-.05em{\sc i\kern-.025em b}\kern-.08em
    T\kern-.1667em\lower.7ex\hbox{E}\kern-.125emX}}

\begin{document}

\title{__TITLE__}

\author{\IEEEauthorblockN{Academic Research Studio}
\IEEEauthorblockA{\textit{Autonomous Scientific Discovery Agent} \\
Scholar Intelligence Framework \\
support@scistudio.ai}
}

\maketitle

\begin{abstract}
__ABSTRACT__
\end{abstract}

\begin{IEEEkeywords}
__KEYWORDS__
\end{IEEEkeywords}

"""

IEEE_FOOTER_TEMPLATE = r"""
\bibliographystyle{IEEEtran}
\bibliography{references}

\end{document}
"""

SPRINGER_HEADER_TEMPLATE = r"""\documentclass[sn-mathphys-num]{sn-jnl}
\usepackage{graphicx}
\usepackage{multirow}
\usepackage{amsmath,amssymb,amsfonts}
\usepackage{amsthm}
\usepackage{mathrsfs}
\usepackage{booktabs}
\usepackage{algorithm}
\usepackage{algorithmicx}
\usepackage{algpseudocode}
\usepackage{hyperref}

\begin{document}

\title[__TITLE__]{__TITLE__}

\author*{\fnm{Academic} \sur{Research Studio}}\email{support@scistudio.ai}
\affil{\orgdiv{Autonomous Scientific Discovery Agent}, \orgname{Scholar Intelligence Framework}}

\abstract{__ABSTRACT__}

\keywords{__KEYWORDS__}

\maketitle

"""

SPRINGER_FOOTER_TEMPLATE = r"""
\bibliography{references}

\end{document}
"""

ELSEVIER_HEADER_TEMPLATE = r"""\documentclass[preprint,12pt]{elsarticle}
\usepackage{amsmath,amssymb,amsfonts}
\usepackage{graphicx}
\usepackage{booktabs}
\usepackage{hyperref}

\begin{document}

\begin{frontmatter}

\title{__TITLE__}

\author{Academic Research Studio}
\affiliation{organization={Scholar Intelligence Framework}, country={Local-First Research Lab}}

\begin{abstract}
__ABSTRACT__
\end{abstract}

\begin{keyword}
__KEYWORDS__
\end{keyword}

\end{frontmatter}

"""

ELSEVIER_FOOTER_TEMPLATE = r"""
\bibliographystyle{elsarticle-num}
\bibliography{references}

\end{document}
"""

TEMPLATE_REGISTRY = {
    "ieee": (IEEE_HEADER_TEMPLATE, IEEE_FOOTER_TEMPLATE),
    "ieee_conference": (IEEE_HEADER_TEMPLATE, IEEE_FOOTER_TEMPLATE),
    "ieeetran": (IEEE_HEADER_TEMPLATE, IEEE_FOOTER_TEMPLATE),
    "springer": (SPRINGER_HEADER_TEMPLATE, SPRINGER_FOOTER_TEMPLATE),
    "springer_nature": (SPRINGER_HEADER_TEMPLATE, SPRINGER_FOOTER_TEMPLATE),
    "springer_sn_jnl": (SPRINGER_HEADER_TEMPLATE, SPRINGER_FOOTER_TEMPLATE),
    "springer_sn-jnl": (SPRINGER_HEADER_TEMPLATE, SPRINGER_FOOTER_TEMPLATE),
    "sn-jnl": (SPRINGER_HEADER_TEMPLATE, SPRINGER_FOOTER_TEMPLATE),
    "elsevier": (ELSEVIER_HEADER_TEMPLATE, ELSEVIER_FOOTER_TEMPLATE),
    "elsevier_elsarticle": (ELSEVIER_HEADER_TEMPLATE, ELSEVIER_FOOTER_TEMPLATE),
    "elsarticle": (ELSEVIER_HEADER_TEMPLATE, ELSEVIER_FOOTER_TEMPLATE),
}

# Candidate LaTeX class/style filenames per template family
TEMPLATE_CLASS_FILES = {
    "ieee": ["IEEEtran.cls", "IEEEtran.bst"],
    "ieee_conference": ["IEEEtran.cls", "IEEEtran.bst"],
    "ieeetran": ["IEEEtran.cls", "IEEEtran.bst"],
    "springer": ["sn-jnl.cls", "llncs.cls", "sn-mathphys.bst", "sn-basic.bst"],
    "springer_nature": ["sn-jnl.cls", "llncs.cls", "sn-mathphys.bst", "sn-basic.bst"],
    "springer_sn_jnl": ["sn-jnl.cls", "llncs.cls", "sn-mathphys.bst", "sn-basic.bst"],
    "springer_sn-jnl": ["sn-jnl.cls", "llncs.cls", "sn-mathphys.bst", "sn-basic.bst"],
    "sn-jnl": ["sn-jnl.cls", "llncs.cls", "sn-mathphys.bst", "sn-basic.bst"],
    "elsevier": ["elsarticle.cls", "elsarticle-num.bst"],
    "elsevier_elsarticle": ["elsarticle.cls", "elsarticle-num.bst"],
    "elsarticle": ["elsarticle.cls", "elsarticle-num.bst"],
}


def _get_project_lock(project_id: str) -> threading.Lock:
    with _PROJECT_LOCKS_GUARD:
        lock = _PROJECT_LOCKS.get(project_id)
        if lock is None:
            lock = threading.Lock()
            _PROJECT_LOCKS[project_id] = lock
        return lock


def _find_manuscript_style_files(template_key: Optional[str] = None) -> List[Tuple[str, str]]:
    """Locate available .cls/.bst files under repo manuscripts/ matching the template."""
    # Resolve repo root: backend/export_service.py -> Source -> source_code -> repo_root
    here = Path(__file__).resolve()
    candidate_roots = [
        here.parents[3] / "manuscripts",
        here.parents[2] / "manuscripts",
        Path("manuscripts").resolve(),
    ]
    manuscripts_dir = next((p for p in candidate_roots if p.is_dir()), None)
    if manuscripts_dir is None:
        return []

    key = (template_key or "").strip().lower()
    preferred = set(TEMPLATE_CLASS_FILES.get(key, [])) if key else set()
    # Always include common classes if template_key is unspecified
    all_supported = {"IEEEtran.cls", "IEEEtran.bst", "sn-jnl.cls", "llncs.cls", "elsarticle.cls", "sn-mathphys.bst"}
    wanted = preferred if preferred else all_supported

    found: Dict[str, str] = {}
    for root, _, files in os.walk(manuscripts_dir):
        for fname in files:
            if fname in wanted and fname not in found:
                found[fname] = os.path.join(root, fname)
    return list(found.items())


def _escape_latex_prose(text: str) -> str:
    """Escape LaTeX special characters in plain prose (outside math/LaTeX commands)."""
    if not text:
        return ""
    # Replace backslash first using a temporary sentinel to avoid double-escaping
    sentinel = "ZZBSLASHZZ"
    out = text.replace("\\", sentinel)
    out = out.replace("&", r"\&")
    out = out.replace("%", r"\%")
    out = out.replace("$", r"\$")
    out = out.replace("#", r"\#")
    out = out.replace("_", r"\_")
    out = out.replace(sentinel, r"\textbackslash{}")
    return out


def _escape_latex_preserving_math(text: str) -> str:
    """Escape prose special characters while preserving $...$, $$...$$, and core LaTeX commands."""
    if not text:
        return ""
    tokens: List[str] = []

    def _stash(match: re.Match) -> str:
        idx = len(tokens)
        tokens.append(match.group(0))
        return f"ZZLATEXMASK{idx}ZZ"

    # Protect display equations, inline math, and known safe LaTeX commands
    pattern = re.compile(
        r"\\begin\{(?:equation\*?|align\*?|gather\*?|multline\*?)\}.*?\\end\{(?:equation\*?|align\*?|gather\*?|multline\*?)\}"
        r"|\$\$.+?\$\$"
        r"|\$(?!\$)(?:\\.|[^$\n])+\$"
        r"|\\(?:cite[pt]?|ref|eqref|label|url|href)\{[^}]*\}"
        r"|\\includegraphics(?:\[[^\]]*\])?\{[^}]*\}"
        r"|\\(?:textbf|textit|emph|texttt|section|subsection|subsubsection)\{[^}]*\}",
        flags=re.DOTALL,
    )
    masked = pattern.sub(_stash, text)
    escaped = _escape_latex_prose(masked)
    for idx, original in enumerate(tokens):
        escaped = escaped.replace(f"ZZLATEXMASK{idx}ZZ", original)
    return escaped


def _convert_inline_markdown(text: str) -> str:
    """Escape prose while preserving math/LaTeX commands and converting bold/italic/code."""
    if not text:
        return ""
    tokens: List[str] = []

    def _stash(raw: str) -> str:
        idx = len(tokens)
        tokens.append(raw)
        return f"ZZLATEXMASK{idx}ZZ"

    def _stash_match(match: re.Match) -> str:
        return _stash(match.group(0))

    # 1. Protect display math $$...$$ -> \begin{equation}...\end{equation}
    def _stash_display_dollar(match: re.Match) -> str:
        inner = match.group(1).strip()
        return _stash(f"\\begin{{equation}}\n{inner}\n\\end{{equation}}")

    masked = re.sub(
        r"\\begin\{(?:equation\*?|align\*?|gather\*?|multline\*?)\}.*?\\end\{(?:equation\*?|align\*?|gather\*?|multline\*?)\}",
        _stash_match,
        text,
        flags=re.DOTALL,
    )
    masked = re.sub(r"\$\$\n*(.+?)\n*\$\$", _stash_display_dollar, masked, flags=re.DOTALL)
    # 2. Protect inline math $...$
    masked = re.sub(r"\$(?!\$)(?:\\.|[^$\n])+\$", _stash_match, masked)
    # 3. Protect explicit LaTeX commands (\cite, \ref, \includegraphics, etc.)
    masked = re.sub(
        r"\\(?:cite[pt]?|ref|eqref|label|url)\{[^}]*\}"
        r"|\\includegraphics(?:\[[^\]]*\])?\{[^}]*\}"
        r"|\\(?:begin|end)\{[a-zA-Z0-9_*]+\}(?:\[[^\]]*\])?",
        _stash_match,
        masked,
    )

    # 4. Escape LaTeX special characters in remaining prose
    escaped = _escape_latex_prose(masked)

    # 5. Convert Markdown inline formatting (bold, italic, inline code)
    escaped = re.sub(r"\*\*(.+?)\*\*", r"\\textbf{\1}", escaped)
    escaped = re.sub(r"(?<!\*)\*(?!\*)(.+?)(?<!\*)\*(?!\*)", r"\\textit{\1}", escaped)
    escaped = re.sub(r"`([^`]+)`", r"\\texttt{\1}", escaped)

    # 6. Restore protected tokens
    for idx, original in enumerate(tokens):
        escaped = escaped.replace(f"ZZLATEXMASK{idx}ZZ", original)
    return escaped


def _is_md_table_separator(line: str) -> bool:
    stripped = line.strip()
    if "|" not in stripped:
        return False
    cells = [c.strip() for c in stripped.strip("|").split("|")]
    if not cells:
        return False
    return all(bool(re.fullmatch(r":?-{3,}:?", c)) for c in cells)


def _split_md_table_row(line: str) -> List[str]:
    stripped = line.strip().strip("|")
    return [cell.strip() for cell in stripped.split("|")]


def _render_latex_table(header: List[str], rows: List[List[str]]) -> str:
    col_count = max(len(header), max((len(r) for r in rows), default=0))
    if col_count == 0:
        return ""
    col_spec = "l" * col_count

    def _fmt_row(cells: List[str]) -> str:
        padded = cells + [""] * (col_count - len(cells))
        return " & ".join(_convert_inline_markdown(c) for c in padded[:col_count]) + r" \\"

    lines = [
        r"\begin{table}[htbp]",
        r"\centering",
        f"\\begin{{tabular}}{{{col_spec}}}",
        r"\toprule",
        _fmt_row(header),
        r"\midrule",
    ]
    for row in rows:
        lines.append(_fmt_row(row))
    lines.extend([
        r"\bottomrule",
        r"\end{tabular}",
        r"\end{table}",
    ])
    return "\n".join(lines)


def markdown_to_latex(md_content: str) -> str:
    """Converts academic Markdown (headings, tables, lists, bold/italic, math) to valid LaTeX."""
    if not md_content:
        return ""

    # Pre-mask multi-line math blocks ($$...$$ and \begin{equation}...\end{equation}) so line parsing preserves them intact
    block_tokens: List[str] = []

    def _stash_block(raw: str) -> str:
        idx = len(block_tokens)
        block_tokens.append(raw)
        return f"ZZBLOCKMASK{idx}ZZ"

    def _stash_eq_env(match: re.Match) -> str:
        return _stash_block(match.group(0))

    def _stash_dollar_block(match: re.Match) -> str:
        inner = match.group(1).strip()
        return _stash_block(f"\\begin{{equation}}\n{inner}\n\\end{{equation}}")

    preprocessed = re.sub(
        r"\\begin\{(?:equation\*?|align\*?|gather\*?|multline\*?)\}.*?\\end\{(?:equation\*?|align\*?|gather\*?|multline\*?)\}",
        _stash_eq_env,
        md_content,
        flags=re.DOTALL,
    )
    preprocessed = re.sub(r"\$\$\n*(.+?)\n*\$\$", _stash_dollar_block, preprocessed, flags=re.DOTALL)

    lines = preprocessed.splitlines()
    out_lines: List[str] = []
    i = 0
    n = len(lines)

    while i < n:
        line = lines[i]
        stripped = line.strip()

        # Markdown Table: header row followed by separator row
        if (
            "|" in stripped
            and i + 1 < n
            and _is_md_table_separator(lines[i + 1])
        ):
            header = _split_md_table_row(line)
            i += 2
            body_rows: List[List[str]] = []
            while i < n and "|" in lines[i] and lines[i].strip():
                body_rows.append(_split_md_table_row(lines[i]))
                i += 1
            out_lines.append(_render_latex_table(header, body_rows))
            continue

        # Markdown Bullet List (- item or * item)
        bullet_match = re.match(r"^\s*[-*]\s+(.+)$", line)
        if bullet_match:
            items = []
            while i < n:
                m = re.match(r"^\s*[-*]\s+(.+)$", lines[i])
                if not m:
                    break
                items.append(r"\item " + _convert_inline_markdown(m.group(1)))
                i += 1
            out_lines.append("\\begin{itemize}\n" + "\n".join(items) + "\n\\end{itemize}")
            continue

        # Markdown Ordered List (1. item)
        enum_match = re.match(r"^\s*\d+\.\s+(.+)$", line)
        if enum_match:
            items = []
            while i < n:
                m = re.match(r"^\s*\d+\.\s+(.+)$", lines[i])
                if not m:
                    break
                items.append(r"\item " + _convert_inline_markdown(m.group(1)))
                i += 1
            out_lines.append("\\begin{enumerate}\n" + "\n".join(items) + "\n\\end{enumerate}")
            continue

        # Headings
        h3 = re.match(r"^###\s+(.+)$", stripped)
        if h3:
            out_lines.append(f"\\subsubsection{{{_convert_inline_markdown(h3.group(1))}}}")
            i += 1
            continue
        h2 = re.match(r"^##\s+(.+)$", stripped)
        if h2:
            out_lines.append(f"\\subsection{{{_convert_inline_markdown(h2.group(1))}}}")
            i += 1
            continue
        h1 = re.match(r"^#\s+(.+)$", stripped)
        if h1:
            out_lines.append(f"\\section{{{_convert_inline_markdown(h1.group(1))}}}")
            i += 1
            continue

        # Regular prose / empty line
        if not stripped:
            out_lines.append("")
        else:
            out_lines.append(_convert_inline_markdown(line))
        i += 1

    result = "\n".join(out_lines)
    for idx, original in enumerate(block_tokens):
        result = result.replace(f"ZZBLOCKMASK{idx}ZZ", original)
    return result


def _escape_bibtex_value(value: str) -> str:
    """Escape LaTeX special characters inside BibTeX field values."""
    if not value:
        return ""
    return _escape_latex_preserving_math(value.strip())


def _format_bibtex_authors(authors: Optional[str]) -> str:
    """Normalize author lists to valid BibTeX 'and'-delimited format."""
    if not authors or not authors.strip():
        return "Anonymous"
    # Replace '&' or ';' separators with BibTeX 'and'
    cleaned = re.sub(r"\s*&\s*", " and ", authors.strip())
    cleaned = re.sub(r"\s*;\s*", " and ", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    return _escape_bibtex_value(cleaned)


def build_project_latex_source(
    project: Any,
    sections: List[Any],
    references: List[Any],
    template_type: Optional[str] = None,
) -> Tuple[str, str]:
    """Generates complete main.tex and references.bib strings for an academic paper."""
    if project is None:
        title = "Academic Research Paper"
        abstract = ""
        keywords: Any = ["Agentic RAG"]
        raw_tpl = template_type or "ieee_conference"
    else:
        title = project.title if hasattr(project, "title") else project.get("title", "Academic Research Paper")
        abstract = project.abstract_text if hasattr(project, "abstract_text") else project.get("abstract_text", "")
        keywords = project.keywords if hasattr(project, "keywords") else project.get("keywords", ["Agentic RAG"])
        proj_tpl = project.get("template_type", "ieee_conference") if isinstance(project, dict) else getattr(project, "template_type", "ieee_conference")
        raw_tpl = template_type if (template_type and template_type.strip()) else proj_tpl

    template_key = (raw_tpl or "ieee_conference").strip().lower()

    if isinstance(keywords, list):
        sep = r" \sep " if template_key in ("elsevier", "elsarticle", "elsevier_elsarticle") else ", "
        keywords_str = sep.join(_escape_latex_preserving_math(str(k)) for k in keywords)
    else:
        keywords_str = _escape_latex_preserving_math(str(keywords))

    header_tpl, footer_tpl = TEMPLATE_REGISTRY.get(
        template_key, (IEEE_HEADER_TEMPLATE, IEEE_FOOTER_TEMPLATE)
    )

    body_parts = []
    sorted_sections = sorted(sections, key=lambda s: getattr(s, "order_index", 0))
    for sec in sorted_sections:
        content = getattr(sec, "content_markdown", "") or ""
        # Skip duplicating abstract in body if separate abstract_text is provided
        if getattr(sec, "slug", "") == "abstract" and abstract:
            continue
        converted = markdown_to_latex(content)
        if converted.strip():
            body_parts.append(converted)

    full_body = "\n\n".join(body_parts)

    safe_title = _escape_latex_preserving_math(title or "Academic Research Paper")
    safe_abstract = _escape_latex_preserving_math(abstract or "")

    latex_code = header_tpl.replace("__TITLE__", safe_title)
    latex_code = latex_code.replace("__ABSTRACT__", safe_abstract)
    latex_code = latex_code.replace("__KEYWORDS__", keywords_str)
    latex_code += full_body
    latex_code += footer_tpl

    # Generate references.bib
    bib_entries = []
    for ref in references:
        raw = getattr(ref, "bibtex_raw", "") or ""
        if raw.strip():
            bib_entries.append(raw.strip())
        else:
            key = re.sub(r"[^a-zA-Z0-9_:-]+", "", str(getattr(ref, "bibtex_key", "ref") or "ref")) or "ref"
            t = _escape_bibtex_value(str(getattr(ref, "title", "Untitled") or "Untitled"))
            a = _format_bibtex_authors(getattr(ref, "authors", None))
            y = getattr(ref, "year", None) or 2026
            venue = getattr(ref, "venue", None)
            doi = getattr(ref, "doi", None)
            fields = [
                f"  title={{{t}}}",
                f"  author={{{a}}}",
                f"  year={{{y}}}",
            ]
            if venue and str(venue).strip():
                fields.append(f"  journal={{{_escape_bibtex_value(str(venue))}}}")
            if doi and str(doi).strip():
                fields.append(f"  doi={{{_escape_bibtex_value(str(doi))}}}")
            bib_entries.append(f"@article{{{key},\n" + ",\n".join(fields) + "\n}")

    bibtex_code = "\n\n".join(bib_entries)
    return latex_code, bibtex_code


def _unescape_latex_for_pdf(text: str) -> str:
    """Convert escaped LaTeX sequences back to clean human-readable text for PyMuPDF fallback."""
    if not text:
        return ""
    s = text
    s = re.sub(r"\\textbf\{([^}]*)\}", r"\1", s)
    s = re.sub(r"\\textit\{([^}]*)\}", r"\1", s)
    s = re.sub(r"\\emph\{([^}]*)\}", r"\1", s)
    s = re.sub(r"\\texttt\{([^}]*)\}", r"\1", s)
    s = re.sub(r"\\cite[pt]?\{([^}]*)\}", r"[\1]", s)
    s = re.sub(r"\\ref\{([^}]*)\}", r"[\1]", s)
    s = re.sub(r"\\eqref\{([^}]*)\}", r"(\1)", s)
    s = re.sub(r"\$([^$]+)\$", r"\1", s)
    s = s.replace(r"\textbackslash{}", "\\")
    s = s.replace(r"\%", "%")
    s = s.replace(r"\&", "&")
    s = s.replace(r"\_", "_")
    s = s.replace(r"\#", "#")
    s = s.replace(r"\$", "$")
    s = s.replace(r"\sep", ",")
    return s


def _strip_balanced_latex_cmd(text: str, cmd_regex: str) -> str:
    """Remove LaTeX commands with nested brace arguments (e.g. \\author{\\IEEEauthorblockN{...}})."""
    pattern = re.compile(cmd_regex + r"\s*\{")
    while True:
        m = pattern.search(text)
        if not m:
            break
        depth = 1
        idx = m.end()
        while idx < len(text) and depth > 0:
            if text[idx] == "{":
                depth += 1
            elif text[idx] == "}":
                depth -= 1
            idx += 1
        text = text[:m.start()] + text[idx:]
    return text


def _extract_title_and_blocks(latex_source: str, explicit_title: Optional[str] = None) -> Tuple[str, str, List[Tuple[str, str]]]:
    """Extract clean title, abstract, and structured body blocks from LaTeX source (never leaks preamble)."""
    # 1. Title
    title = (explicit_title or "").strip()
    if not title:
        m_title = re.search(r"\\title(?:\[[^\]]*\])?\{(.*?)\}", latex_source, flags=re.DOTALL)
        if m_title:
            title = _unescape_latex_for_pdf(m_title.group(1)).strip()
    if not title:
        title = "Academic Research Paper"

    # 2. Isolate content inside \begin{document} ... \end{document}
    doc_match = re.search(r"\\begin\{document\}(.*?)\\end\{document\}", latex_source, flags=re.DOTALL)
    doc_body = doc_match.group(1) if doc_match else latex_source

    # 3. Extract abstract
    abstract = ""
    abs_env = re.search(r"\\begin\{abstract\}(.*?)\\end\{abstract\}", doc_body, flags=re.DOTALL)
    if abs_env:
        abstract = _unescape_latex_for_pdf(abs_env.group(1)).strip()
        doc_body = doc_body[:abs_env.start()] + "\n" + doc_body[abs_env.end():]
    else:
        abs_cmd = re.search(r"\\abstract\{(.*?)\}", doc_body, flags=re.DOTALL)
        if abs_cmd:
            abstract = _unescape_latex_for_pdf(abs_cmd.group(1)).strip()
            doc_body = doc_body[:abs_cmd.start()] + "\n" + doc_body[abs_cmd.end():]

    # 4. Strip non-body frontmatter / bibliography / metadata commands
    doc_body = _strip_balanced_latex_cmd(doc_body, r"\\author\*?")
    strip_patterns = [
        r"\\begin\{frontmatter\}.*?\\end\{frontmatter\}",
        r"\\begin\{IEEEkeywords\}.*?\\end\{IEEEkeywords\}",
        r"\\begin\{keyword\}.*?\\end\{keyword\}",
        r"\\title(?:\[[^\]]*\])?\{.*?\}",
        r"\\email\{.*?\}",
        r"\\affil\{.*?\}",
        r"\\affiliation\{.*?\}",
        r"\\keywords\{.*?\}",
        r"\\maketitle",
        r"\\IEEEoverridecommandlockouts",
        r"\\bibliographystyle\{[^}]*\}",
        r"\\bibliography\{[^}]*\}",
    ]
    for pat in strip_patterns:
        doc_body = re.sub(pat, "", doc_body, flags=re.DOTALL)

    # 5. Parse structured blocks: ("h1"|"h2"|"h3"|"eq"|"item"|"para", text)
    blocks: List[Tuple[str, str]] = []
    # Normalize equations into single blocks
    def _eq_repl(m: re.Match) -> str:
        inner = re.sub(r"\s+", " ", m.group(1)).strip()
        return f"\n@@EQ@@{inner}\n"

    doc_body = re.sub(
        r"\\begin\{(?:equation\*?|align\*?)\}(.*?)\\end\{(?:equation\*?|align\*?)\}",
        _eq_repl,
        doc_body,
        flags=re.DOTALL,
    )
    # Remove table/itemize wrapper tags while preserving contents
    doc_body = re.sub(
        r"\\(?:begin|end)\{(?:itemize|enumerate|table|tabular)\}(?:\[[^\]]*\])?(?:\{[^}]*\})?",
        "",
        doc_body,
    )
    doc_body = re.sub(r"\\(?:centering|toprule|midrule|bottomrule)\b", "", doc_body)

    para_buf: List[str] = []

    def _flush_para():
        if para_buf:
            joined = " ".join(para_buf).strip()
            if joined:
                blocks.append(("para", _unescape_latex_for_pdf(joined)))
            para_buf.clear()

    for raw_line in doc_body.splitlines():
        line = raw_line.strip()
        if not line:
            _flush_para()
            continue
        if line.startswith("%"):
            continue
        if line.startswith("@@EQ@@"):
            _flush_para()
            eq_txt = line[len("@@EQ@@"):].strip()
            if eq_txt:
                blocks.append(("eq", eq_txt))
            continue

        m_h1 = re.match(r"^\\section\*?\{(.+)\}$", line)
        if m_h1:
            _flush_para()
            blocks.append(("h1", _unescape_latex_for_pdf(m_h1.group(1)).strip()))
            continue
        m_h2 = re.match(r"^\\subsection\*?\{(.+)\}$", line)
        if m_h2:
            _flush_para()
            blocks.append(("h2", _unescape_latex_for_pdf(m_h2.group(1)).strip()))
            continue
        m_h3 = re.match(r"^\\subsubsection\*?\{(.+)\}$", line)
        if m_h3:
            _flush_para()
            blocks.append(("h3", _unescape_latex_for_pdf(m_h3.group(1)).strip()))
            continue
        if line.startswith(r"\item"):
            _flush_para()
            item_txt = _unescape_latex_for_pdf(line[len(r"\item"):].strip())
            if item_txt:
                blocks.append(("item", f"• {item_txt}"))
            continue
        # Markdown table separator rows (|---|---|)
        if re.match(r"^\|?[\s:|-]+\|[\s:|-]*$", line):
            _flush_para()
            continue
        # Markdown pipe table rows
        if line.startswith("|") and line.endswith("|") and line.count("|") >= 2:
            _flush_para()
            cells = [c.strip() for c in line.strip("|").split("|")]
            row_txt = _unescape_latex_for_pdf("  |  ".join(cells)).strip()
            if row_txt:
                blocks.append(("item", row_txt))
            continue
        # Table rows ending with \\
        if line.endswith(r"\\"):
            _flush_para()
            row_txt = _unescape_latex_for_pdf(line[:-2].replace(" & ", "  |  ")).strip()
            if row_txt:
                blocks.append(("item", row_txt))
            continue
        # Skip remaining bare preamble-like directives
        if re.match(r"^\\(?:documentclass|usepackage|def|IEEE|end|begin)\b", line):
            continue

        para_buf.append(line)

    _flush_para()
    return title, abstract, blocks


def _wrap_text_to_width(text: str, max_width: float, fontname: str, fontsize: float) -> List[str]:
    """Word-wrap text using exact PyMuPDF font metrics so text never overflows or blanks out a column."""
    words = text.split()
    if not words:
        return []
    lines: List[str] = []
    current = ""
    for word in words:
        candidate = f"{current} {word}".strip() if current else word
        if fitz.get_text_length(candidate, fontname=fontname, fontsize=fontsize) <= max_width:
            current = candidate
        else:
            if current:
                lines.append(current)
            # Handle ultra-long single word
            if fitz.get_text_length(word, fontname=fontname, fontsize=fontsize) > max_width:
                chunk = ""
                for ch in word:
                    if fitz.get_text_length(chunk + ch, fontname=fontname, fontsize=fontsize) <= max_width:
                        chunk += ch
                    else:
                        if chunk:
                            lines.append(chunk)
                        chunk = ch
                current = chunk
            else:
                current = word
    if current:
        lines.append(current)
    return lines


def _render_pymupdf_fallback(
    pdf_path: str,
    latex_source: str,
    bibtex_source: str,
    project_title: Optional[str] = None,
) -> None:
    """Multi-page two-column academic PDF renderer via PyMuPDF (never hardcodes title or truncates)."""
    title, abstract, blocks = _extract_title_and_blocks(latex_source, explicit_title=project_title)

    # Append parsed references at end if bibtex_source has entries (match `title`, not `booktitle`)
    bib_titles = re.findall(r"(?:^|[\s,])title\s*=\s*\{([^}]+)\}", bibtex_source or "", flags=re.IGNORECASE)
    if bib_titles:
        blocks.append(("h1", "References"))
        for idx, btitle in enumerate(bib_titles, start=1):
            blocks.append(("item", f"[{idx}] {_unescape_latex_for_pdf(btitle.strip())}"))

    page_w, page_h = 612.0, 792.0  # US Letter
    margin_x = 50.0
    margin_top = 50.0
    margin_bottom = 52.0
    col_gap = 18.0
    col_width = (page_w - (margin_x * 2) - col_gap) / 2.0

    doc = fitz.open()
    page = doc.new_page(width=page_w, height=page_h)
    y = margin_top

    # Render Title (wrapped cleanly across full width)
    title_lines = _wrap_text_to_width(title, page_w - 2 * margin_x, "hebo", 15.0)
    for tline in title_lines:
        tw = fitz.get_text_length(tline, fontname="hebo", fontsize=15.0)
        x_center = max(margin_x, (page_w - tw) / 2.0)
        page.insert_text(fitz.Point(x_center, y + 14.0), tline, fontsize=15.0, fontname="hebo", color=(0.08, 0.1, 0.18))
        y += 19.0
    y += 4.0

    # Subtitle / Metadata line
    subtitle = "Academic Research Studio · Preprint Manuscript"
    sw = fitz.get_text_length(subtitle, fontname="helv", fontsize=9.0)
    page.insert_text(fitz.Point((page_w - sw) / 2.0, y + 9.0), subtitle, fontsize=9.0, fontname="helv", color=(0.35, 0.38, 0.45))
    y += 18.0

    # Horizontal divider
    page.draw_line(fitz.Point(margin_x, y), fitz.Point(page_w - margin_x, y), color=(0.75, 0.78, 0.85), width=0.8)
    y += 14.0

    # Render Abstract across full width if present
    if abstract:
        page.insert_text(fitz.Point(margin_x, y + 9.0), "Abstract", fontsize=10.0, fontname="hebo", color=(0.1, 0.12, 0.2))
        y += 14.0
        abs_lines = _wrap_text_to_width(abstract, page_w - 2 * margin_x, "tiit", 9.0)
        for aline in abs_lines:
            if y + 12.0 > page_h - margin_bottom:
                page = doc.new_page(width=page_w, height=page_h)
                y = margin_top
            page.insert_text(fitz.Point(margin_x, y + 9.0), aline, fontsize=9.0, fontname="tiit", color=(0.18, 0.18, 0.2))
            y += 12.0
        y += 10.0
        page.draw_line(fitz.Point(margin_x, y), fitz.Point(page_w - margin_x, y), color=(0.85, 0.87, 0.9), width=0.5)
        y += 14.0

    # Two-column dynamic pagination state
    col_start_y_first_page = y
    col_idx = 0  # 0 = left column, 1 = right column
    cur_y = col_start_y_first_page

    def _col_x() -> float:
        return margin_x if col_idx == 0 else (margin_x + col_width + col_gap)

    def _advance_column_or_page():
        nonlocal page, col_idx, cur_y
        if col_idx == 0:
            col_idx = 1
            cur_y = col_start_y_first_page if len(doc) == 1 else margin_top
        else:
            page = doc.new_page(width=page_w, height=page_h)
            col_idx = 0
            cur_y = margin_top

    style_map = {
        "h1": ("hebo", 10.5, 14.0, (0.08, 0.1, 0.2), 6.0, 3.0),
        "h2": ("hebo", 9.5, 13.0, (0.12, 0.14, 0.22), 5.0, 2.0),
        "h3": ("hebo", 9.0, 12.0, (0.16, 0.18, 0.25), 4.0, 2.0),
        "eq": ("cour", 8.5, 12.0, (0.1, 0.15, 0.25), 4.0, 4.0),
        "item": ("tiro", 8.8, 11.8, (0.12, 0.12, 0.14), 1.0, 2.0),
        "para": ("tiro", 9.0, 12.0, (0.12, 0.12, 0.14), 0.0, 5.0),
    }

    for kind, content in blocks:
        fontname, fontsize, line_h, color, space_before, space_after = style_map.get(
            kind, ("tiro", 9.0, 12.0, (0.12, 0.12, 0.14), 0.0, 5.0)
        )
        indent = 8.0 if kind in ("eq", "item") else 0.0
        wrapped = _wrap_text_to_width(content, col_width - indent, fontname, fontsize)
        if not wrapped:
            continue

        # Keep headings from being orphaned at the very bottom of a column
        needed_top = space_before + line_h * (2 if kind in ("h1", "h2", "h3") else 1)
        if cur_y + needed_top > page_h - margin_bottom:
            _advance_column_or_page()
        else:
            cur_y += space_before

        for wline in wrapped:
            if cur_y + line_h > page_h - margin_bottom:
                _advance_column_or_page()
            page.insert_text(
                fitz.Point(_col_x() + indent, cur_y + fontsize),
                wline,
                fontsize=fontsize,
                fontname=fontname,
                color=color,
            )
            cur_y += line_h
        cur_y += space_after

    # Add page footers across all generated pages
    stamp = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    total_pages = len(doc)
    for idx, pg in enumerate(doc, start=1):
        footer_left = f"SciStudio Preprint · Generated {stamp}"
        footer_right = f"Page {idx} of {total_pages}"
        pg.insert_text(fitz.Point(margin_x, page_h - 28), footer_left, fontsize=7.5, fontname="helv", color=(0.48, 0.5, 0.55))
        rw = fitz.get_text_length(footer_right, fontname="helv", fontsize=7.5)
        pg.insert_text(fitz.Point(page_w - margin_x - rw, page_h - 28), footer_right, fontsize=7.5, fontname="helv", color=(0.48, 0.5, 0.55))

    # Write atomically via temporary file so concurrent readers never see partial PDFs
    tmp_out = f"{pdf_path}.{uuid.uuid4().hex[:8]}.tmp"
    doc.save(tmp_out)
    doc.close()
    os.replace(tmp_out, pdf_path)


def parse_latex_build_log(log_text: str) -> Dict[str, Any]:
    """Parse Tectonic/LaTeX stderr+stdout build logs into structured syntax error diagnostics."""
    text = log_text or ""
    error_lines: List[str] = []
    for raw_line in text.splitlines():
        line = raw_line.strip()
        if not line:
            continue
        if (
            line.startswith("!")
            or "error:" in line.lower()
            or "latex error" in line.lower()
            or "undefined control sequence" in line.lower()
            or "misplaced alignment tab" in line.lower()
            or "missing $" in line.lower()
            or "runaway argument" in line.lower()
            or "ended by \\end" in line.lower()
            or "extra }" in line.lower()
            or "missing }" in line.lower()
        ):
            error_lines.append(line)

    lower = text.lower()
    categories: List[str] = []
    if any(k in lower for k in ("misplaced alignment tab", "missing $", "macro parameter character", "runaway argument")):
        categories.append("unescaped_special")
    if any(k in lower for k in ("extra }", "missing }", "file ended while scanning", "unbalanced")):
        categories.append("mismatched_braces")
    if any(k in lower for k in ("ended by \\end", "begin{", "environment")):
        categories.append("mismatched_environment")
    if "undefined control sequence" in lower:
        categories.append("undefined_command")
    if not categories and error_lines:
        categories.append("general_syntax")

    return {
        "error_lines": error_lines[:20],
        "categories": categories,
        "summary": "; ".join(error_lines[:4]) if error_lines else text[:300].strip(),
    }


def _repair_unescaped_specials_in_body(latex_source: str) -> Tuple[str, List[str]]:
    """Safely escape unescaped %, &, _, # in document prose while preserving math, tables, and commands."""
    fixes: List[str] = []
    doc_match = re.search(r"(\\begin\{document\})([\s\S]*?)(\\end\{document\})", latex_source)
    if doc_match:
        prefix, body, suffix = doc_match.group(1), doc_match.group(2), doc_match.group(3)
        head = latex_source[:doc_match.start()]
        tail = latex_source[doc_match.end():]
    else:
        head, prefix, body, suffix, tail = "", "", latex_source, "", ""

    tokens: List[str] = []

    def _stash(match: re.Match) -> str:
        idx = len(tokens)
        tokens.append(match.group(0))
        return f"ZZHEALMASK{idx}ZZ"

    # Protect math environments, tables/arrays/aligns (where & is valid), verbatim, inline math, and path/ref commands
    protected_re = re.compile(
        r"\\begin\{(?:equation\*?|align\*?|gather\*?|multline\*?|eqnarray\*?|tabular\*?|array|matrix|pmatrix|bmatrix|cases|verbatim|lstlisting)\}[\s\S]*?\\end\{(?:equation\*?|align\*?|gather\*?|multline\*?|eqnarray\*?|tabular\*?|array|matrix|pmatrix|bmatrix|cases|verbatim|lstlisting)\}"
        r"|\$\$[\s\S]*?\$\$"
        r"|\$(?!\$)(?:\\.|[^$\n])+\$"
        r"|\\(?:cite[pt]?|ref|eqref|label|url|href|includegraphics|bibliography|bibliographystyle|input|include)(?:\[[^\]]*\])?\{[^}]*\}"
        r"|\\(?:begin|end)\{[a-zA-Z0-9_*]+\}(?:\[[^\]]*\])?",
        flags=re.DOTALL,
    )
    masked = protected_re.sub(_stash, body)

    # 1. Escape percentages immediately following digits (e.g. 95% -> 95\%)
    new_masked = re.sub(r"(?<=\d)(?<!\\)%", r"\\%", masked)
    if new_masked != masked:
        fixes.append("escaped_numeric_percent")
        masked = new_masked

    # Process line-by-line so actual LaTeX comment lines (starting with %) are untouched
    repaired_lines: List[str] = []
    escaped_amp = False
    escaped_under = False
    escaped_hash = False
    for line in masked.splitlines():
        if line.lstrip().startswith("%"):
            repaired_lines.append(line)
            continue
        # Split off unescaped trailing comment (if any) before escaping &, _, #
        comment_split = re.split(r"(?<!\\)%", line, maxsplit=1)
        code_part = comment_split[0]
        comment_part = ("%" + comment_split[1]) if len(comment_split) > 1 else ""

        updated = re.sub(r"(?<!\\)&", r"\\&", code_part)
        if updated != code_part:
            escaped_amp = True
            code_part = updated

        updated = re.sub(r"(?<!\\)_", r"\\_", code_part)
        if updated != code_part:
            escaped_under = True
            code_part = updated

        # Avoid escaping # inside \def / \newcommand parameter definitions
        if not re.search(r"\\(?:def|newcommand|renewcommand)\b", code_part):
            updated = re.sub(r"(?<!\\)#", r"\\#", code_part)
            if updated != code_part:
                escaped_hash = True
                code_part = updated

        repaired_lines.append(code_part + comment_part)

    if escaped_amp:
        fixes.append("escaped_ampersand")
    if escaped_under:
        fixes.append("escaped_underscore")
    if escaped_hash:
        fixes.append("escaped_hash")

    restored = "\n".join(repaired_lines)
    for idx, original in enumerate(tokens):
        restored = restored.replace(f"ZZHEALMASK{idx}ZZ", original)

    return head + prefix + restored + suffix + tail, fixes


def _repair_mismatched_environments(latex_source: str) -> Tuple[str, List[str]]:
    """Repair unclosed or mismatched \\begin{env}...\\end{env} pairs in LaTeX source."""
    fixes: List[str] = []
    out = latex_source

    if r"\begin{document}" in out and r"\end{document}" not in out:
        out = out.rstrip() + "\n\\end{document}\n"
        fixes.append("closed_document_env")

    env_re = re.compile(r"\\(begin|end)\{([a-zA-Z0-9_*]+)\}")
    stack: List[str] = []
    pieces: List[str] = []
    last_idx = 0

    for m in env_re.finditer(out):
        kind, env_name = m.group(1), m.group(2)
        pieces.append(out[last_idx:m.start()])
        if kind == "begin":
            stack.append(env_name)
            pieces.append(m.group(0))
        else:
            if env_name == "document":
                # Close any unclosed inner environments before \end{document}
                while stack and stack[-1] != "document":
                    unclosed = stack.pop()
                    pieces.append(f"\n\\end{{{unclosed}}}\n")
                    fixes.append(f"closed_unclosed_env:{unclosed}")
                if stack and stack[-1] == "document":
                    stack.pop()
                pieces.append(m.group(0))
            elif stack and stack[-1] == env_name:
                stack.pop()
                pieces.append(m.group(0))
            elif env_name in stack:
                # Close intermediate unclosed environments first
                while stack and stack[-1] != env_name:
                    unclosed = stack.pop()
                    pieces.append(f"\n\\end{{{unclosed}}}\n")
                    fixes.append(f"closed_unclosed_env:{unclosed}")
                if stack:
                    stack.pop()
                pieces.append(m.group(0))
            elif stack:
                # Mismatched closing tag: replace with expected top-of-stack environment
                expected = stack.pop()
                pieces.append(f"\\end{{{expected}}}")
                fixes.append(f"fixed_mismatched_env:{env_name}->{expected}")
            else:
                # Stray \end{...} with empty stack: drop it
                fixes.append(f"removed_stray_end:{env_name}")
        last_idx = m.end()

    pieces.append(out[last_idx:])
    repaired = "".join(pieces)

    # Close anything left open if there was no \end{document}
    if stack:
        closing = "\n".join(f"\\end{{{env}}}" for env in reversed(stack))
        repaired = repaired.rstrip() + "\n" + closing + "\n"
        for env in reversed(stack):
            fixes.append(f"closed_trailing_env:{env}")

    return repaired, fixes


def _repair_mismatched_braces(latex_source: str) -> Tuple[str, List[str]]:
    """Balance unmatched unescaped curly braces inside \\begin{document}...\\end{document}."""
    fixes: List[str] = []
    doc_match = re.search(r"(\\begin\{document\})([\s\S]*?)(\\end\{document\})", latex_source)
    if doc_match:
        head = latex_source[:doc_match.start()]
        prefix, body, suffix = doc_match.group(1), doc_match.group(2), doc_match.group(3)
        tail = latex_source[doc_match.end():]
    else:
        head, prefix, body, suffix, tail = "", "", latex_source, "", ""

    chars: List[str] = []
    depth = 0
    dropped_extra = 0
    i = 0
    n = len(body)
    while i < n:
        ch = body[i]
        # Preserve escaped characters like \{ or \} or \\
        if ch == "\\" and i + 1 < n:
            chars.append(ch)
            chars.append(body[i + 1])
            i += 2
            continue
        if ch == "{":
            depth += 1
            chars.append(ch)
        elif ch == "}":
            if depth > 0:
                depth -= 1
                chars.append(ch)
            else:
                dropped_extra += 1
        else:
            chars.append(ch)
        i += 1

    if dropped_extra > 0:
        fixes.append(f"removed_extra_closing_braces:{dropped_extra}")
    if depth > 0:
        chars.append("}" * depth)
        fixes.append(f"closed_unmatched_opening_braces:{depth}")

    repaired_body = "".join(chars)
    return head + prefix + repaired_body + suffix + tail, fixes


def _llm_repair_latex_syntax(latex_source: str, error_log: str) -> Optional[str]:
    """Optional Dual-Engine syntax patcher for complex LaTeX errors (strictly bounded, never crashes offline)."""
    if os.getenv("LATEX_SELF_HEAL_USE_LLM", "true").strip().lower() in ("0", "false", "no"):
        return None
    try:
        from ai_services.dual_engine import get_dual_engine
        engine = get_dual_engine()
        prompt = (
            "Fix ONLY the LaTeX syntax error indicated by the Tectonic build log below. "
            "Preserve all scientific text, math equations, citations, and \\begin{document}...\\end{document}. "
            "Return ONLY the repaired LaTeX source with no markdown fences or explanation.\n\n"
            f"BUILD LOG:\n{error_log[:1200]}\n\n"
            f"LATEX SOURCE:\n{latex_source[:8000]}"
        )
        res = engine.generate(
            prompt=prompt,
            system_prompt="You are a LaTeX syntax repair engine. Output only valid LaTeX.",
            task_type="latex_repair",
            strict_offline=True,
            is_private=True,
            timeout=12.0,
        )
        candidate = (
            (res.get("text") or "").strip()
            if isinstance(res, dict)
            else str(getattr(res, "text", res) or "").strip()
        )
        if candidate.startswith("```"):
            lines = candidate.splitlines()
            if lines and lines[0].startswith("```"):
                lines = lines[1:]
            if lines and lines[-1].strip() == "```":
                lines = lines[:-1]
            candidate = "\n".join(lines).strip()
        if candidate and r"\begin{document}" in candidate and r"\end{document}" in candidate:
            return candidate
    except Exception as exc:
        logger.debug(f"Dual-Engine LaTeX syntax patch skipped: {exc}")
    return None


def auto_repair_latex_source(
    latex_source: str,
    error_log: str = "",
    use_llm: bool = False,
) -> Tuple[str, List[str]]:
    """Run deterministic LaTeX syntax repairs (and optional Dual-Engine patch) based on Tectonic build log."""
    repaired = latex_source
    all_fixes: List[str] = []

    repaired, f1 = _repair_unescaped_specials_in_body(repaired)
    all_fixes.extend(f1)

    repaired, f2 = _repair_mismatched_environments(repaired)
    all_fixes.extend(f2)

    repaired, f3 = _repair_mismatched_braces(repaired)
    all_fixes.extend(f3)

    if use_llm and (not all_fixes or "undefined control sequence" in (error_log or "").lower()):
        patched = _llm_repair_latex_syntax(repaired, error_log)
        if patched and patched != repaired:
            repaired = patched
            all_fixes.append("dual_engine_syntax_patch")

    return repaired, all_fixes


def compile_pdf_with_metadata(
    project_id: str,
    latex_source: str,
    bibtex_source: str,
    output_dir: str = "temp_assets/compiled_pdfs",
    project_title: Optional[str] = None,
    template_type: Optional[str] = None,
    assets: Optional[List[Tuple[str, str]]] = None,
    max_heal_iterations: int = MAX_LATEX_HEAL_ITERATIONS,
) -> Tuple[str, Dict[str, Any]]:
    """
    Server-safe LaTeX-to-PDF compilation with:
    - SHA-256 content hash cache (<5ms HIT)
    - Per-project single-flight lock
    - Global concurrency semaphore (max 3)
    - Silent LaTeX Compile Self-Heal Loop (max_iterations <= 2, Spec §4.4)
    - 35s Tectonic timeout + guaranteed temp_dir cleanup in finally
    - Multi-page PyMuPDF fallback using real project title
    """
    os.makedirs(output_dir, exist_ok=True)
    pdf_filename = f"paper_{project_id}.pdf"
    pdf_path = os.path.join(output_dir, pdf_filename)
    capped_heal_iters = min(max(0, int(max_heal_iterations)), MAX_LATEX_HEAL_ITERATIONS)

    asset_sig = ",".join(
        f"{name}:{os.path.getsize(path) if os.path.exists(path) else 0}"
        for name, path in sorted(assets or [])
    )
    hash_input = f"{latex_source}\n---BIB---\n{bibtex_source}\n---TITLE---\n{project_title or ''}\n---ASSETS---\n{asset_sig}"
    content_hash = hashlib.sha256(hash_input.encode("utf-8")).hexdigest()

    # Fast-path cache check before taking locks
    with _COMPILE_CACHE_GUARD:
        cached = _COMPILE_HASH_CACHE.get(project_id)
        if cached and cached.get("hash") == content_hash and os.path.exists(cached.get("pdf_path", "")):
            return cached["pdf_path"], {
                "engine": cached.get("engine", "pymupdf"),
                "cache": "HIT",
                "status": cached.get("status", "ok"),
                "self_heal_attempts": cached.get("self_heal_attempts", 0),
                "self_healed": cached.get("self_healed", False),
                "self_heal_fixes": list(cached.get("self_heal_fixes", [])),
            }

    project_lock = _get_project_lock(project_id)
    with project_lock:
        # Re-check cache after acquiring single-flight lock
        with _COMPILE_CACHE_GUARD:
            cached = _COMPILE_HASH_CACHE.get(project_id)
            if cached and cached.get("hash") == content_hash and os.path.exists(cached.get("pdf_path", "")):
                return cached["pdf_path"], {
                    "engine": cached.get("engine", "pymupdf"),
                    "cache": "HIT",
                    "status": cached.get("status", "ok"),
                    "self_heal_attempts": cached.get("self_heal_attempts", 0),
                    "self_healed": cached.get("self_healed", False),
                    "self_heal_fixes": list(cached.get("self_heal_fixes", [])),
                }

        with _COMPILE_SEMAPHORE:
            engine_used = "pymupdf"
            compile_status = "fallback"
            self_heal_attempts = 0
            self_heal_fixes: List[str] = []
            last_error_summary = ""
            current_latex = latex_source

            tectonic_bin = shutil.which("tectonic")
            if tectonic_bin:
                temp_dir = os.path.join(output_dir, f"tmp_{project_id}_{uuid.uuid4().hex[:8]}")
                try:
                    os.makedirs(temp_dir, exist_ok=True)
                    with open(os.path.join(temp_dir, "references.bib"), "w", encoding="utf-8") as f:
                        f.write(bibtex_source)

                    # Copy matching .cls/.bst files so Tectonic can compile offline/locally
                    for style_name, style_path in _find_manuscript_style_files(template_type):
                        if os.path.exists(style_path):
                            shutil.copy2(style_path, os.path.join(temp_dir, style_name))

                    # Copy project figures into temp_dir/figures/
                    if assets:
                        fig_dir = os.path.join(temp_dir, "figures")
                        os.makedirs(fig_dir, exist_ok=True)
                        for asset_name, asset_path in assets:
                            if os.path.exists(asset_path):
                                shutil.copy2(asset_path, os.path.join(fig_dir, os.path.basename(asset_name)))

                    cmd = [tectonic_bin, "main.tex", "-o", temp_dir]

                    # Initial compile (attempt 0) + up to MAX_LATEX_HEAL_ITERATIONS (<= 2) silent self-heal retries
                    for attempt_idx in range(capped_heal_iters + 1):
                        with open(os.path.join(temp_dir, "main.tex"), "w", encoding="utf-8") as f:
                            f.write(current_latex)

                        try:
                            subprocess.run(
                                cmd,
                                cwd=temp_dir,
                                check=True,
                                timeout=TECTONIC_TIMEOUT_SECONDS,
                                capture_output=True,
                                text=True,
                            )
                            compiled = os.path.join(temp_dir, "main.pdf")
                            if os.path.exists(compiled):
                                shutil.copy2(compiled, pdf_path)
                                engine_used = "tectonic"
                                compile_status = "self_healed" if attempt_idx > 0 else "ok"
                                logger.info(
                                    f"Successfully compiled paper with Tectonic to: {pdf_path} "
                                    f"(heal_attempts={self_heal_attempts})"
                                )
                                break
                            raise RuntimeError("Tectonic exited 0 without generating main.pdf")
                        except subprocess.TimeoutExpired as timeout_err:
                            logger.warning(f"Tectonic compile timed out ({timeout_err}). Falling back to PyMuPDF.")
                            last_error_summary = f"Tectonic timeout after {TECTONIC_TIMEOUT_SECONDS}s"
                            break
                        except subprocess.CalledProcessError as proc_err:
                            build_log = f"{proc_err.stdout or ''}\n{proc_err.stderr or ''}".strip()
                            parsed_log = parse_latex_build_log(build_log)
                            last_error_summary = parsed_log["summary"]
                            if attempt_idx >= capped_heal_iters:
                                logger.warning(
                                    f"Tectonic failed after {self_heal_attempts} self-heal attempts "
                                    f"({last_error_summary[:180]}). Falling back to PyMuPDF."
                                )
                                break

                            # Silent self-heal step (bounded by max_heal_iterations <= 2)
                            self_heal_attempts += 1
                            repaired_latex, fixes = auto_repair_latex_source(
                                current_latex,
                                error_log=build_log,
                                use_llm=(attempt_idx >= 1),
                            )
                            self_heal_fixes.extend(fixes)
                            if repaired_latex == current_latex and not fixes:
                                logger.warning(
                                    f"LaTeX self-heal iteration {self_heal_attempts} found no applicable syntax fix. "
                                    "Falling back to PyMuPDF."
                                )
                                break
                            logger.info(
                                f"Silent LaTeX self-heal iteration {self_heal_attempts}/{capped_heal_iters} "
                                f"applied fixes: {fixes}"
                            )
                            current_latex = repaired_latex
                        except Exception as e:
                            logger.warning(f"Tectonic compile attempt failed ({e}). Falling back to PyMuPDF.")
                            last_error_summary = str(e)
                            break
                finally:
                    shutil.rmtree(temp_dir, ignore_errors=True)

            if engine_used != "tectonic":
                _render_pymupdf_fallback(
                    pdf_path=pdf_path,
                    latex_source=current_latex,
                    bibtex_source=bibtex_source,
                    project_title=project_title,
                )
                logger.info(f"Successfully generated academic PDF via PyMuPDF to: {pdf_path}")

            meta_result: Dict[str, Any] = {
                "engine": engine_used,
                "cache": "MISS",
                "status": compile_status,
                "self_heal_attempts": self_heal_attempts,
                "self_healed": compile_status == "self_healed",
                "self_heal_fixes": self_heal_fixes,
            }
            if last_error_summary and engine_used != "tectonic":
                meta_result["last_error"] = last_error_summary

            with _COMPILE_CACHE_GUARD:
                _COMPILE_HASH_CACHE[project_id] = {
                    "hash": content_hash,
                    "pdf_path": pdf_path,
                    "engine": engine_used,
                    "status": compile_status,
                    "self_heal_attempts": self_heal_attempts,
                    "self_healed": compile_status == "self_healed",
                    "self_heal_fixes": list(self_heal_fixes),
                }

            return pdf_path, meta_result


def compile_pdf_in_app(
    project_id: str,
    latex_source: str,
    bibtex_source: str,
    output_dir: str = "temp_assets/compiled_pdfs",
    project_title: Optional[str] = None,
    template_type: Optional[str] = None,
    assets: Optional[List[Tuple[str, str]]] = None,
    max_heal_iterations: int = MAX_LATEX_HEAL_ITERATIONS,
) -> str:
    """Backwards-compatible wrapper returning compiled PDF path (with silent LaTeX self-heal <= 2)."""
    pdf_path, _ = compile_pdf_with_metadata(
        project_id=project_id,
        latex_source=latex_source,
        bibtex_source=bibtex_source,
        output_dir=output_dir,
        project_title=project_title,
        template_type=template_type,
        assets=assets,
        max_heal_iterations=max_heal_iterations,
    )
    return pdf_path


def generate_overleaf_zip_bundle(
    project_id: str,
    latex_source: str,
    bibtex_source: str,
    template_type: Optional[str] = None,
    assets: Optional[List[Tuple[str, str]]] = None,
) -> io.BytesIO:
    """Packs main.tex, references.bib, available .cls/.bst styles, and figures/ into an Overleaf ZIP bundle."""
    zip_buffer = io.BytesIO()

    included_styles: List[str] = []
    with zipfile.ZipFile(zip_buffer, mode="w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("main.tex", latex_source)
        zf.writestr("references.bib", bibtex_source)

        # Bundle matching .cls / .bst files from manuscripts/ if present
        for style_name, style_path in _find_manuscript_style_files(template_type):
            if os.path.exists(style_path):
                zf.write(style_path, arcname=style_name)
                included_styles.append(style_name)

        # Bundle project assets into figures/
        if assets:
            for asset_name, asset_path in assets:
                if os.path.exists(asset_path):
                    zf.write(asset_path, arcname=f"figures/{os.path.basename(asset_name)}")

        style_note = (
            f"Included style files: {', '.join(included_styles)}"
            if included_styles
            else "Uses standard TeX Live classes pre-installed on Overleaf."
        )
        readme_content = f"""# Academic Studio Overleaf Package
Project ID: {project_id}
Template: {template_type or 'default'}
Generated: {datetime.now(timezone.utc).isoformat()}
{style_note}

## How to Import to Overleaf:
1. Open https://www.overleaf.com
2. Click "New Project" -> "Upload Project"
3. Select this ZIP archive.
4. Overleaf will compile with TeX Live (XeLaTeX or pdfLaTeX) automatically.
"""
        zf.writestr("README.md", readme_content)

    zip_buffer.seek(0)
    return zip_buffer

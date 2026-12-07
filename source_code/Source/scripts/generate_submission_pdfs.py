import os
import re
import shutil
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent.parent
OUTPUT_DIR = ROOT / "OVERLEAF_AND_UPGRADE_PACKAGE" / "0_KEY_SUBMISSION_PDFS"
OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

CHROME_PATH = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
if not os.path.exists(CHROME_PATH):
    CHROME_PATH = r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"

KATEX_DIR = ROOT / "source_code/Source/frontend/node_modules/katex/dist"
KATEX_CSS = (KATEX_DIR / "katex.min.css").resolve().as_uri()
KATEX_JS = (KATEX_DIR / "katex.min.js").resolve().as_uri()
AUTORENDER_JS = (KATEX_DIR / "contrib/auto-render.min.js").resolve().as_uri()

print(f"=== GENERATING KEY SUBMISSION PDFS (WITH KATEX ENGINE) ===")
print(f"Output directory: {OUTPUT_DIR}")
print(f"Using browser engine: {CHROME_PATH}")
print(f"KaTeX status: CSS={KATEX_DIR.exists()}, JS={(KATEX_DIR / 'katex.min.js').exists()}")

def md_to_clean_html(md_text: str, doc_title: str, base_dir: Path, style_mode: str = "academic") -> str:
    lines = md_text.splitlines()
    html_lines = []
    in_code = False
    in_table = False
    in_ul = False
    in_math_block = False
    math_lines = []

    for line in lines:
        stripped = line.strip()

        # Multi-line Math block handling ($$)
        if not in_math_block and stripped.startswith("$$"):
            if stripped.endswith("$$") and len(stripped) > 2:
                # Single-line math block: $$ formula $$
                html_lines.append(f'<div class="math-block">{stripped}</div>')
                continue
            else:
                in_math_block = True
                math_lines = [line]
                continue
        elif in_math_block:
            math_lines.append(line)
            if stripped.endswith("$$"):
                in_math_block = False
                full_math = "\n".join(math_lines)
                html_lines.append(f'<div class="math-block">{full_math}</div>')
                math_lines = []
            continue

        # Code block toggle
        if stripped.startswith("```"):
            if in_code:
                html_lines.append("</code></pre>")
                in_code = False
            else:
                html_lines.append("<pre><code>")
                in_code = True
            continue

        if in_code:
            escaped = (line.replace("&", "&amp;")
                           .replace("<", "&lt;")
                           .replace(">", "&gt;"))
            html_lines.append(escaped)
            continue

        # Table handling
        if stripped.startswith("|") and stripped.endswith("|"):
            if not in_table:
                html_lines.append('<table class="styled-table">')
                in_table = True
            cells = [c.strip() for c in stripped[1:-1].split("|")]
            if all(re.match(r"^:?-+:?$", c) for c in cells):
                continue
            is_first_row = len(html_lines) > 0 and html_lines[-1] == '<table class="styled-table">'
            if is_first_row:
                row_html = "<thead><tr>" + "".join(f"<th>{c}</th>" for c in cells) + "</tr></thead><tbody>"
            else:
                row_html = "<tr>" + "".join(f"<td>{c}</td>" for c in cells) + "</tr>"
            html_lines.append(row_html)
            continue
        elif in_table:
            html_lines.append("</tbody></table>")
            in_table = False

        # List items
        if stripped.startswith("* ") or stripped.startswith("- "):
            if not in_ul:
                html_lines.append("<ul>")
                in_ul = True
            item_text = stripped[2:]
            html_lines.append(f"<li>{item_text}</li>")
            continue
        elif in_ul and not (stripped.startswith("* ") or stripped.startswith("- ") or stripped.startswith("  * ") or stripped.startswith("  - ")):
            html_lines.append("</ul>")
            in_ul = False

        # Headings
        if stripped.startswith("#### "):
            html_lines.append(f"<h4>{stripped[5:]}</h4>")
        elif stripped.startswith("### "):
            html_lines.append(f"<h3>{stripped[4:]}</h3>")
        elif stripped.startswith("## "):
            html_lines.append(f"<h2>{stripped[3:]}</h2>")
        elif stripped.startswith("# "):
            html_lines.append(f"<h1>{stripped[2:]}</h1>")
        elif stripped.startswith("> "):
            html_lines.append(f"<blockquote>{stripped[2:]}</blockquote>")
        elif stripped == "---":
            html_lines.append("<hr/>")
        elif stripped == "":
            html_lines.append('<div class="spacer"></div>')
        else:
            html_lines.append(f"<p>{line}</p>")

    if in_table:
        html_lines.append("</tbody></table>")
    if in_ul:
        html_lines.append("</ul>")
    if in_math_block and math_lines:
        html_lines.append(f'<div class="math-block">{"\n".join(math_lines)}</div>')

    content = "\n".join(html_lines)

    # Inline formatting: bold, italic, code, links
    content = re.sub(r"\*\*(.*?)\*\*", r"<strong>\1</strong>", content)
    content = re.sub(r"\*(.*?)\*", r"<em>\1</em>", content)
    content = re.sub(r"`(.*?)`", r"<code>\1</code>", content)
    content = re.sub(r"\[(.*?)\]\((.*?)\)", r'<a href="\2">\1</a>', content)

    # Resolve image links: ![alt](src) -> <div class="fig-box"><img src="abs_path"><p class="caption">alt</p></div>
    def replace_img(match):
        alt = match.group(1)
        src = match.group(2)
        target_path = (base_dir / src).resolve()
        if target_path.exists():
            img_uri = target_path.as_uri()
            return f'<div class="figure-container"><img src="{img_uri}" style="max-width:100%; height:auto; display:block; margin: 10px auto; border-radius:4px; box-shadow: 0 1px 3px rgba(0,0,0,0.1);"><p class="figure-caption">{alt}</p></div>'
        return f'<p><em>[{alt}]</em></p>'

    content = re.sub(r"!\[(.*?)\]\((.*?)\)", replace_img, content)

    if style_mode == "word_vn":
        css_styles = """@page {
    size: A4;
    margin: 20mm 20mm 20mm 30mm;
}
body {
    font-family: 'Times New Roman', Times, serif;
    font-size: 21pt;
    line-height: 1.5;
    color: #000000;
    margin: 0;
    padding: 0;
}
h1 { font-size: 26pt; color: #000000; text-align: center; margin-top: 0; margin-bottom: 12pt; border-bottom: 2px solid #000000; padding-bottom: 8pt; page-break-after: avoid; }
h2 { font-size: 23pt; color: #000000; margin-top: 22pt; margin-bottom: 10pt; border-bottom: 1px solid #64748b; padding-bottom: 5pt; page-break-after: avoid; }
h3 { font-size: 21.5pt; color: #000000; margin-top: 16pt; margin-bottom: 8pt; page-break-after: avoid; }
h4 { font-size: 21pt; font-style: italic; color: #000000; margin-top: 12pt; margin-bottom: 6pt; page-break-after: avoid; }
p { margin: 0 0 10pt 0; text-align: justify; }
ul { margin: 6pt 0 12pt 28pt; padding: 0; }
li { margin-bottom: 6pt; text-align: justify; }
blockquote { border-left: 4px solid #334155; margin: 12pt 0; padding: 10pt 16pt; background: #f8fafc; color: #0f172a; font-style: italic; }
code { font-family: 'Consolas', 'Courier New', monospace; font-size: 16.5pt; background: #f1f5f9; padding: 1pt 4pt; border-radius: 3px; color: #0f172a; word-break: break-word; }
pre { background: #f8fafc; color: #0f172a; border: 1px solid #cbd5e1; padding: 12pt; border-radius: 4px; white-space: pre-wrap; word-break: break-word; page-break-inside: avoid; font-size: 15.5pt; }
pre code { background: transparent; color: inherit; padding: 0; }
table.styled-table { width: 100%; table-layout: fixed; word-wrap: break-word; border-collapse: collapse; margin: 14pt 0; font-size: 18pt; page-break-inside: auto; }
table.styled-table tr { page-break-inside: avoid; }
table.styled-table th, table.styled-table td { border: 1px solid #000000; padding: 7pt 9pt; text-align: left; vertical-align: top; }
table.styled-table th { background-color: #f1f5f9; font-weight: bold; color: #000000; text-align: center; }
hr { border: none; border-top: 1px solid #94a3b8; margin: 16pt 0; }
.spacer { height: 6pt; }
.math-block { margin: 14pt 0; text-align: center; page-break-inside: avoid; }
.figure-container { margin: 16pt 0; text-align: center; page-break-inside: avoid; }
.figure-caption { font-size: 18pt; font-style: italic; color: #1e293b; margin-top: 8pt; text-align: center; }
sup { font-size: 14pt; vertical-align: super; line-height: 0; }"""
    else:
        css_styles = """@page {
    size: A4;
    margin: 20mm 18mm 20mm 18mm;
}
body {
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
    font-size: 10pt;
    line-height: 1.6;
    color: #1e293b;
    margin: 0;
    padding: 0;
}
h1 { font-size: 17pt; color: #0f172a; margin-top: 0; margin-bottom: 8px; border-bottom: 2.5px solid #0284c7; padding-bottom: 6px; page-break-after: avoid; }
h2 { font-size: 13pt; color: #1e3a8a; margin-top: 18px; margin-bottom: 8px; border-bottom: 1px solid #cbd5e1; padding-bottom: 4px; page-break-after: avoid; }
h3 { font-size: 11.5pt; color: #0f766e; margin-top: 14px; margin-bottom: 6px; page-break-after: avoid; }
h4 { font-size: 10.5pt; color: #334155; margin-top: 10px; margin-bottom: 4px; page-break-after: avoid; }
p { margin: 0 0 8px 0; text-align: justify; }
ul { margin: 4px 0 10px 22px; padding: 0; }
li { margin-bottom: 4px; }
blockquote { border-left: 4px solid #0284c7; margin: 10px 0; padding: 8px 14px; background: #f0f9ff; color: #0369a1; border-radius: 0 4px 4px 0; }
code { font-family: 'Consolas', 'Courier New', monospace; font-size: 9pt; background: #f1f5f9; padding: 2px 4px; border-radius: 3px; color: #b91c1c; }
pre { background: #0f172a; color: #f8fafc; padding: 12px; border-radius: 6px; overflow-x: auto; page-break-inside: avoid; }
pre code { background: transparent; color: inherit; padding: 0; }
table.styled-table { width: 100%; border-collapse: collapse; margin: 12px 0; font-size: 9pt; page-break-inside: avoid; }
table.styled-table th, table.styled-table td { border: 1px solid #cbd5e1; padding: 6px 9px; text-align: left; }
table.styled-table th { background-color: #f1f5f9; font-weight: bold; color: #0f172a; }
table.styled-table tr:nth-child(even) { background-color: #f8fafc; }
hr { border: none; border-top: 1px solid #e2e8f0; margin: 16px 0; }
.spacer { height: 5px; }
.math-block { margin: 12px 0; text-align: center; page-break-inside: avoid; }
.figure-container { margin: 16px 0; text-align: center; page-break-inside: avoid; }
.figure-caption { font-size: 9pt; font-style: italic; color: #475569; margin-top: 6px; text-align: center; }
sup { font-size: 8pt; vertical-align: super; line-height: 0; }"""

    template = f"""<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<title>{doc_title}</title>
<link rel="stylesheet" href="{KATEX_CSS}">
<script src="{KATEX_JS}"></script>
<script src="{AUTORENDER_JS}"></script>
<style>
{css_styles}
</style>
</head>
<body>
{content}
<script>
document.addEventListener("DOMContentLoaded", function() {{
    if (typeof renderMathInElement !== 'undefined') {{
        renderMathInElement(document.body, {{
            delimiters: [
                {{left: '$$', right: '$$', display: true}},
                {{left: '$', right: '$', display: false}}
            ],
            throwOnError: false
        }});
    }}
}});
</script>
</body>
</html>"""
    return template

def render_md_to_pdf(md_path: Path, pdf_path: Path, title: str, style_mode: str = "academic"):
    if not md_path.exists():
        print(f"  [Skip] {md_path.name} not found.")
        return
    with open(md_path, "r", encoding="utf-8") as f:
        md_text = f.read()

    html = md_to_clean_html(md_text, title, md_path.parent, style_mode=style_mode)
    temp_html = pdf_path.with_suffix(".temp.html")
    with open(temp_html, "w", encoding="utf-8") as f:
        f.write(html)

    temp_pdf = pdf_path.with_suffix(".temp.pdf")
    cmd = [
        CHROME_PATH,
        "--headless",
        "--no-sandbox",
        "--disable-gpu",
        "--no-pdf-header-footer",
        "--run-all-compositor-stages-before-draw",
        "--virtual-time-budget=5000",
        f"--print-to-pdf={temp_pdf.resolve()}",
        str(temp_html.resolve())
    ]
    subprocess.run(cmd, check=True)
    if temp_html.exists():
        temp_html.unlink()
    if temp_pdf.exists():
        try:
            shutil.move(str(temp_pdf), str(pdf_path))
            print(f"  -> Generated: {pdf_path.name} ({pdf_path.stat().st_size / 1024:.1f} KB)")
        except PermissionError:
            fallback_pdf = pdf_path.with_name(pdf_path.stem + "_TimesNewRoman_14pt.pdf")
            shutil.move(str(temp_pdf), str(fallback_pdf))
            print(f"  -> [Warning] {pdf_path.name} is locked/open! Saved updated file as: {fallback_pdf.name} ({fallback_pdf.stat().st_size / 1024:.1f} KB)")

# 1. Generate Rebuttal / Feedback Report PDF (Word/WPS Times New Roman 14pt format)
render_md_to_pdf(
    ROOT / "feedback" / "BAO_CAO_GIAI_TRINH_VA_TRA_LOI_Y_KIEN_GVHD.md",
    OUTPUT_DIR / "Bao_Cao_Giai_Trinh_Y_Kien_GVHD.pdf",
    "Báo cáo giải trình và phản hồi ý kiến GVHD",
    style_mode="word_vn"
)

# 2. Generate Paper 1 PDF (Springer Nature)
render_md_to_pdf(
    ROOT / "manuscripts" / "paper1_springer_nature" / "Tiered_Self_Corrective_Agentic_RAG_Springer.md",
    OUTPUT_DIR / "Paper1_Springer_Tiered_Self_Corrective_RAG.pdf",
    "Paper 1: Tiered Self-Corrective Agentic RAG (Springer Nature)"
)

# 3. Generate Paper 2 PDF (Elsevier Software Impacts)
render_md_to_pdf(
    ROOT / "manuscripts" / "paper2_software_impacts" / "SciStudio_Software_Impacts.md",
    OUTPUT_DIR / "Paper2_Software_Impacts_SciStudio.pdf",
    "Paper 2: SciStudio Software Impacts (Elsevier)"
)

# 4. Copy High-Res Vector Figures for Direct Inspection
fig1_src = ROOT / "manuscripts" / "paper1_springer_nature" / "figures" / "fig1_overall_architecture.pdf"
if fig1_src.exists():
    shutil.copy2(fig1_src, OUTPUT_DIR / "Fig1_Overall_Architecture_Vector.pdf")
    print(f"  -> Copied Fig1_Overall_Architecture_Vector.pdf")

fig2_src = ROOT / "manuscripts" / "paper1_springer_nature" / "figures" / "fig2_langgraph_state_machine.pdf"
if fig2_src.exists():
    shutil.copy2(fig2_src, OUTPUT_DIR / "Fig2_LangGraph_State_Machine_Vector.pdf")
    print(f"  -> Copied Fig2_LangGraph_State_Machine_Vector.pdf")

fig3_src = ROOT / "manuscripts" / "paper2_software_impacts" / "figures" / "fig3_scistudio_software_architecture.pdf"
if fig3_src.exists():
    shutil.copy2(fig3_src, OUTPUT_DIR / "Fig3_SciStudio_Software_Architecture_Vector.pdf")
    print(f"  -> Copied Fig3_SciStudio_Software_Architecture_Vector.pdf")

# 5. Write README_QUICK_ATTACH.md
readme_path = OUTPUT_DIR / "README_QUICK_ATTACH.md"
with open(readme_path, "w", encoding="utf-8") as f:
    f.write("""# DIRECT SUBMISSION PDFS (FOR EMAIL ATTACHMENTS)

Thư mục này tập hợp các tệp PDF quan trọng nhất để bạn đính kèm trực tiếp vào email gửi Thầy hướng dẫn:

## Danh mục tệp PDF trong thư mục:
1. `Paper1_Springer_Tiered_Self_Corrective_RAG.pdf`: Bản thảo hoàn chỉnh Bài 1 (Springer Nature format, đã render công thức toán học chuẩn KaTeX).
2. `Paper2_Software_Impacts_SciStudio.pdf`: Bản thảo hoàn chỉnh Bài 2 (Elsevier Software Impacts format, có Code Metadata Table và số liệu thực thi).
3. `Bao_Cao_Giai_Trinh_Y_Kien_GVHD.pdf`: Báo cáo giải trình chi tiết đối chiếu toàn bộ các chỉ đạo và thẩm định AI review của Thầy.
4. `Fig1_Overall_Architecture_Vector.pdf`: Sơ đồ kiến trúc tổng quan hệ thống (Fig 1) định dạng Vector PDF 300 DPI có Title.
5. `Fig2_LangGraph_State_Machine_Vector.pdf`: Máy trạng thái LangGraph (Fig 2) định dạng Vector PDF 300 DPI có Title.
6. `Fig3_SciStudio_Software_Architecture_Vector.pdf`: Kiến trúc 4 tầng SciStudio (Fig 3) định dạng Vector PDF 300 DPI có Title.

*Lưu ý: Bạn cũng có thể tải file PDF biên dịch chính thức với sn-jnl/elsarticle 2 cột trực tiếp từ Overleaf và thả đè vào đây nếu muốn.*
""")

print("\n=== FINISHED GENERATING SUBMISSION PDFS ===")

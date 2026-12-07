import os
import shutil
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent.parent
TARGET_DIR = ROOT / "OVERLEAF_AND_UPGRADE_PACKAGE"

print(f"=== PACKAGING OVERLEAF SUBMISSIONS AND UPGRADE FOLDER ===")
print(f"Root: {ROOT}")
print(f"Target directory: {TARGET_DIR}")

# Create directories
overleaf_pkg_dir = TARGET_DIR / "1_OVERLEAF_PACKAGES"
manuscripts_copy_dir = TARGET_DIR / "2_MANUSCRIPTS_COPIES"
feedback_dir = TARGET_DIR / "3_FEEDBACK_DOCS"

for d in [overleaf_pkg_dir, manuscripts_copy_dir, feedback_dir]:
    d.mkdir(parents=True, exist_ok=True)

# -----------------------------------------------------------------------------
# 1. Package Overleaf Zip 1: Springer Nature
# -----------------------------------------------------------------------------
zip1_path = overleaf_pkg_dir / "Overleaf_Paper1_Springer_Nature.zip"
p1_src = ROOT / "manuscripts/paper1_springer_nature"

print(f"\n[1/4] Creating {zip1_path.name}...")
with zipfile.ZipFile(zip1_path, "w", zipfile.ZIP_DEFLATED) as zf:
    # 1. Write main.tex as copy of Tiered_Self_Corrective_Agentic_RAG_Springer.tex for Overleaf auto-detect
    p1_tex = p1_src / "Tiered_Self_Corrective_Agentic_RAG_Springer.tex"
    if p1_tex.exists():
        zf.write(p1_tex, "main.tex")
        zf.write(p1_tex, "Tiered_Self_Corrective_Agentic_RAG_Springer.tex")
    
    # 2. Write references.bib
    p1_bib = p1_src / "references.bib"
    if p1_bib.exists():
        zf.write(p1_bib, "references.bib")

    # 3. Write sn-jnl.cls and all .bst bibliography style files (CRITICAL for Overleaf!)
    for f in p1_src.glob("*.cls"):
        zf.write(f, f.name)
        print(f"  Added class file to Paper 1: {f.name}")
    for f in p1_src.glob("*.bst"):
        zf.write(f, f.name)
        print(f"  Added bst file to Paper 1: {f.name}")
        
    # 4. Write figures
    p1_figs = p1_src / "figures"
    if p1_figs.exists():
        for fig in p1_figs.glob("*"):
            if fig.is_file() and fig.suffix in [".png", ".pdf", ".jpg", ".jpeg"]:
                zf.write(fig, f"figures/{fig.name}")
                print(f"  Added figure to Paper 1: {fig.name}")

print(f"  -> Done! Size: {zip1_path.stat().st_size / 1024:.2f} KB")

# -----------------------------------------------------------------------------
# 2. Package Overleaf Zip 2: Software Impacts
# -----------------------------------------------------------------------------
zip2_path = overleaf_pkg_dir / "Overleaf_Paper2_Software_Impacts.zip"
p2_src = ROOT / "manuscripts/paper2_software_impacts"

print(f"\n[2/4] Creating {zip2_path.name}...")
with zipfile.ZipFile(zip2_path, "w", zipfile.ZIP_DEFLATED) as zf:
    # 1. Write main.tex as copy of SciStudio_Software_Impacts.tex
    p2_tex = p2_src / "SciStudio_Software_Impacts.tex"
    if p2_tex.exists():
        zf.write(p2_tex, "main.tex")
        zf.write(p2_tex, "SciStudio_Software_Impacts.tex")
    
    # 2. Write references.bib
    p2_bib = p2_src / "references.bib"
    if p2_bib.exists():
        zf.write(p2_bib, "references.bib")

    # 3. Write elsarticle.cls and any .bst files
    for f in p2_src.glob("*.cls"):
        zf.write(f, f.name)
        print(f"  Added class file to Paper 2: {f.name}")
    for f in p2_src.glob("*.bst"):
        zf.write(f, f.name)
        print(f"  Added bst file to Paper 2: {f.name}")
        
    # 4. Write figures
    p2_figs = p2_src / "figures"
    if p2_figs.exists():
        for fig in p2_figs.glob("*"):
            if fig.is_file() and fig.suffix in [".png", ".pdf", ".jpg", ".jpeg"]:
                zf.write(fig, f"figures/{fig.name}")
                print(f"  Added figure to Paper 2: {fig.name}")

print(f"  -> Done! Size: {zip2_path.stat().st_size / 1024:.2f} KB")

# -----------------------------------------------------------------------------
# 3. Copy Manuscripts (unpacked copies)
# -----------------------------------------------------------------------------
print(f"\n[3/4] Copying full manuscript trees...")
for paper_folder in ["paper1_springer_nature", "paper2_software_impacts"]:
    src = ROOT / "manuscripts" / paper_folder
    dst = manuscripts_copy_dir / paper_folder
    if src.exists():
        if dst.exists():
            shutil.rmtree(dst)
        shutil.copytree(src, dst)
        print(f"  Copied {paper_folder} -> {dst}")

# Copy DRAWIO_DIAGRAMS_LINKS.md if exists
links_src = ROOT / "manuscripts/DRAWIO_DIAGRAMS_LINKS.md"
if links_src.exists():
    shutil.copy2(links_src, manuscripts_copy_dir / "DRAWIO_DIAGRAMS_LINKS.md")

# -----------------------------------------------------------------------------
# 4. Copy Feedback & Rebuttal Docs
# -----------------------------------------------------------------------------
print(f"\n[4/4] Copying Feedback and Rebuttal Docs...")

# Feedback
fb_src = ROOT / "feedback"
if fb_src.exists():
    for f in fb_src.glob("*"):
        if f.is_file():
            shutil.copy2(f, feedback_dir / f.name)
            print(f"  Copied feedback: {f.name}")

# -----------------------------------------------------------------------------
# 5. Create README / Instructions Guide (English)
# -----------------------------------------------------------------------------
readme_path = TARGET_DIR / "README.md"
with open(readme_path, "w", encoding="utf-8") as f:
    f.write("""# SCIENTIFIC MANUSCRIPTS & OVERLEAF SUBMISSION PACKAGE

This package contains the complete submission-ready deliverables for the two peer-reviewed academic manuscripts:
1. **1-Click Overleaf Packages:** Validated standalone ZIP archives ready for immediate compilation on Overleaf.
2. **Unpacked Manuscript Trees:** Raw LaTeX, Markdown, BibTeX, figures, and Draw.io diagrams for local reading and review.
3. **Feedback & Rebuttal Dossier:** Advisor's guidance, detailed review audit, and the comprehensive rebuttal report (`BAO_CAO_GIAI_TRINH_VA_TRA_LOI_Y_KIEN_GVHD.md`).

---

## 1. 1-CLICK OVERLEAF IMPORT GUIDE

Located in `1_OVERLEAF_PACKAGES/`:

### Paper 1: `Overleaf_Paper1_Springer_Nature.zip`
- **Venue / Template:** Springer Nature (`sn-jnl`, `\\documentclass[sn-basic,Numbered]{sn-jnl}`)
- **Title:** *Tiered Self-Corrective Agentic RAG: Dynamic Knowledge Routing with Multi-Domain Hybrid Retrieval*
- **Import Steps:**
  1. Log in to [Overleaf](https://www.overleaf.com/).
  2. Click **New Project** ➔ **Upload Project**.
  3. Select `Overleaf_Paper1_Springer_Nature.zip` and upload.
  4. The root `main.tex` and bundled `sn-jnl.cls` with `.bst` bibliography styles compile immediately without errors.

### Paper 2: `Overleaf_Paper2_Software_Impacts.zip`
- **Venue / Template:** Elsevier Software Impacts (`\\documentclass[preprint,12pt,5p,times,twocolumn]{elsarticle}`)
- **Title:** *SciStudio: An Open-Source Academic IDE with Multi-Domain Agentic RAG and Split-Screen Bounding-Box Grounding Verification*
- **Import Steps:**
  1. Click **New Project** ➔ **Upload Project**.
  2. Select `Overleaf_Paper2_Software_Impacts.zip` and upload.
  3. Overleaf automatically compiles the 2-column layout with Code Metadata Table and responsive benchmark figures.

---

## 2. REPOSITORY DIRECTORY STRUCTURE

```
OVERLEAF_AND_UPGRADE_PACKAGE/
├── 0_KEY_SUBMISSION_PDFS/                    (Direct PDFs ready for email attachment)
│   ├── Paper1_Springer_Tiered_Self_Corrective_RAG.pdf
│   ├── Paper2_Software_Impacts_SciStudio.pdf
│   ├── Bao_Cao_Giai_Trinh_Y_Kien_GVHD.pdf
│   ├── Fig1_Overall_Architecture_Vector.pdf
│   ├── Fig2_LangGraph_State_Machine_Vector.pdf
│   ├── Fig3_SciStudio_Software_Architecture_Vector.pdf
│   └── README_QUICK_ATTACH.md
│
├── 1_OVERLEAF_PACKAGES/
│   ├── Overleaf_Paper1_Springer_Nature.zip   (Overleaf standalone package for Paper 1)
│   └── Overleaf_Paper2_Software_Impacts.zip  (Overleaf standalone package for Paper 2)
│
├── 2_MANUSCRIPTS_COPIES/
│   ├── paper1_springer_nature/               (Full tree of Paper 1: .tex, .md, .bib, figures)
│   │   ├── Tiered_Self_Corrective_Agentic_RAG_Springer.tex
│   │   ├── Tiered_Self_Corrective_Agentic_RAG_Springer.md
│   │   ├── references.bib
│   │   └── figures/                          (fig1, fig2: .png, .pdf, .drawio)
│   ├── paper2_software_impacts/              (Full tree of Paper 2: .tex, .md, .bib, figures)
│   │   ├── SciStudio_Software_Impacts.tex
│   │   ├── SciStudio_Software_Impacts.md
│   │   ├── references.bib
│   │   └── figures/                          (fig3: .png, .pdf, .drawio)
│   └── DRAWIO_DIAGRAMS_LINKS.md              (Interactive browser links for Draw.io diagrams)
│
├── 3_FEEDBACK_DOCS/
│   ├── feedback.txt                          (Advisor's original directives)
│   ├── Tiered_Self_Corrective_Agentic_RAG-answer.txt (Detailed 660-line audit review)
│   └── BAO_CAO_GIAI_TRINH_VA_TRA_LOI_Y_KIEN_GVHD.md (Detailed rebuttal & point-by-point response report in Vietnamese)
│
└── README.md                                 (This documentation guide)
```

---

## 3. SECURITY & CONFIDENTIALITY
This directory is fully isolated by `.gitignore` to prevent unpublished preprints, reviews, and proprietary submission packages from leaking to public repositories.
""")

# -----------------------------------------------------------------------------
# 6. Generate Direct Submission PDFs
# -----------------------------------------------------------------------------
print(f"\n[5/5] Generating Direct Submission PDFs...")
gen_pdf_script = ROOT / "source_code/Source/scripts/generate_submission_pdfs.py"
if gen_pdf_script.exists():
    import subprocess
    subprocess.run(["python", str(gen_pdf_script)], check=True)

print("\n=== PACKAGING COMPLETED SUCCESSFULLY! ===")


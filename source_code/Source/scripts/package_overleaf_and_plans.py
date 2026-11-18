import os
import shutil
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent.parent
TARGET_DIR = ROOT / "KLTN_OVERLEAF_AND_UPGRADE_PACKAGE"

print(f"=== PACKAGING OVERLEAF SUBMISSIONS AND UPGRADE FOLDER ===")
print(f"Root: {ROOT}")
print(f"Target directory: {TARGET_DIR}")

# Create directories
overleaf_pkg_dir = TARGET_DIR / "1_OVERLEAF_PACKAGES"
manuscripts_copy_dir = TARGET_DIR / "2_MANUSCRIPTS_COPIES"
feedback_dir = TARGET_DIR / "3_FEEDBACK_DOCS"
upgrade_plans_dir = TARGET_DIR / "4_UPGRADE_PLANS"

for d in [overleaf_pkg_dir, manuscripts_copy_dir, feedback_dir, upgrade_plans_dir]:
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
# 4. Copy Feedback & Upgrade Plans
# -----------------------------------------------------------------------------
print(f"\n[4/4] Copying Feedback and Upgrade Plans...")

# Feedback
fb_src = ROOT / "feedback"
if fb_src.exists():
    for f in fb_src.glob("*"):
        if f.is_file():
            shutil.copy2(f, feedback_dir / f.name)
            print(f"  Copied feedback: {f.name}")

# Upgrade Plans & Wireframes
upgrade_src = ROOT / "docs/software_upgrade_plan"
if upgrade_src.exists():
    for item in upgrade_src.glob("*"):
        dst_item = upgrade_plans_dir / item.name
        if item.is_file():
            shutil.copy2(item, dst_item)
            print(f"  Copied upgrade plan file: {item.name}")
        elif item.is_dir():
            if dst_item.exists():
                shutil.rmtree(dst_item)
            shutil.copytree(item, dst_item)
            print(f"  Copied upgrade plan directory: {item.name}")

# -----------------------------------------------------------------------------
# 5. Create README / Instructions Guide
# -----------------------------------------------------------------------------
readme_path = TARGET_DIR / "HUONG_DAN_SU_DUNG.md"
with open(readme_path, "w", encoding="utf-8") as f:
    f.write("""# HƯỚNG DẪN SỬ DỤNG GÓI BÀI BÁO OVERLEAF & KẾ HOẠCH NÂNG CẤP

Thư mục này được tạo tự động nhằm tập hợp đầy đủ:
1. Hai gói zip bài báo chuẩn bị sẵn để tải trực tiếp lên Overleaf.
2. Bản sao đầy đủ của 2 bài báo (LaTeX, Markdown, BibTeX, Figures).
3. Tài liệu phản biện và góp ý của Giảng viên hướng dẫn.
4. Toàn bộ kế hoạch thiết kế UI/UX và Wireframe của hệ thống SciStudio.

---

## 1. CÁCH TẢI LÊN OVERLEAF (1-CLICK UPLOAD)

Trong thư mục `1_OVERLEAF_PACKAGES/` có sẵn 2 file ZIP:

### Bài báo 1: `Overleaf_Paper1_Springer_Nature.zip`
- **Mẫu:** Springer Nature (`sn-jnl`, `\documentclass[sn-basic,Numbered]{sn-jnl}`)
- **Cách nạp vào Overleaf:**
  1. Đăng nhập [Overleaf](https://www.overleaf.com/).
  2. Chọn **New Project** ➔ **Upload Project**.
  3. Chọn file `Overleaf_Paper1_Springer_Nature.zip` và ấn Upload.
  4. File `main.tex` đã được thiết lập sẵn, Overleaf sẽ tự động biên dịch PDF ngay lập tức!

### Bài báo 2: `Overleaf_Paper2_Software_Impacts.zip`
- **Mẫu:** Elsevier Software Impacts (`\documentclass[preprint,12pt,5p,times,twocolumn]{elsarticle}`)
- **Cách nạp vào Overleaf:**
  1. Chọn **New Project** ➔ **Upload Project**.
  2. Chọn file `Overleaf_Paper2_Software_Impacts.zip` và ấn Upload.
  3. Overleaf tự động nhận diện `main.tex` và biên dịch ra định dạng 2 cột của Elsevier kèm Bảng `Code Metadata Table`!

---

## 2. CẤU TRÚC THƯ MỤC CHI TIẾT

```
KLTN_OVERLEAF_AND_UPGRADE_PACKAGE/
├── 1_OVERLEAF_PACKAGES/
│   ├── Overleaf_Paper1_Springer_Nature.zip   (Zip upload Overleaf cho Bài 1)
│   └── Overleaf_Paper2_Software_Impacts.zip  (Zip upload Overleaf cho Bài 2)
│
├── 2_MANUSCRIPTS_COPIES/
│   ├── paper1_springer_nature/               (Bản sao bài báo Springer Nature)
│   │   ├── Tiered_Self_Corrective_Agentic_RAG_Springer.tex
│   │   ├── Tiered_Self_Corrective_Agentic_RAG_Springer.md
│   │   ├── references.bib
│   │   └── figures/                          (fig1, fig2, fig3: .png, .pdf, .drawio)
│   ├── paper2_software_impacts/              (Bản sao bài báo Software Impacts)
│   │   ├── SciStudio_Software_Impacts.tex
│   │   ├── SciStudio_Software_Impacts.md
│   │   ├── references.bib
│   │   └── figures/                          (fig1, fig2, fig3: .png, .pdf, .drawio)
│   └── DRAWIO_DIAGRAMS_LINKS.md              (Link tương tác draw.io trên trình duyệt)
│
├── 3_FEEDBACK_DOCS/
│   ├── feedback.txt                          (Ý kiến chỉ đạo của GVHD)
│   └── Tiered_Self_Corrective_Agentic_RAG-answer.txt (Phản biện chi tiết 660 dòng)
│
├── 4_UPGRADE_PLANS/
│   ├── 07_UI_DESIGN_MASTER_PLAN.md           (Kế hoạch thiết kế UI Master Plan)
│   ├── 08_UI_ELEMENT_POSITIONING_SPEC.md     (Đặc tả vị trí & tọa độ chi tiết)
│   └── ui_wireframes/                        (Wireframe Draw.io /chat và /studio)
│       ├── ui_screen_chat_structure.drawio
│       ├── ui_screen_studio_structure.drawio
│       └── UI_WIREFRAMES_LINKS.md            (Link mở Wireframe trên diagrams.net)
│
└── HUONG_DAN_SU_DUNG.md                      (File hướng dẫn này)
```

---

## 3. LƯU Ý BẢO MẬT
Toàn bộ thư mục này nằm trong dự án nội bộ và đã được bảo vệ bởi `.gitignore`, đảm bảo không bao giờ bị lộ hay đẩy nhầm lên kho mã nguồn công khai (theo đúng yêu cầu của Giảng viên).
""")

print("\n=== PACKAGING COMPLETED SUCCESSFULLY! ===")


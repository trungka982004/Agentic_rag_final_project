"""
Download 4 public open-access arXiv PDFs into data/raw/it/ so reviewers can test
SciStudio's hybrid retrieval and PyMuPDF bounding-box viewer inside Docker without
redistributing copyrighted publisher PDFs in the repository.
"""
import argparse
import os
import sys
import urllib.request
from pathlib import Path

SOURCE_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(SOURCE_ROOT))

DEMO_ARXIV_PAPERS = [
    ("2305.06983", "Active Retrieval Augmented Generation.pdf"),
    ("2401.15884", "Corrective Retrieval Augmented Generation.pdf"),
    ("2310.11511", "Self-RAG Learning to Retrieve Generate and Critique.pdf"),
    ("2402.03367", "BGE M3-Embedding Multi-Lingual Multi-Functionality Multi-Granularity.pdf"),
]


def main():
    parser = argparse.ArgumentParser(description="Fetch 4 open-access arXiv demo PDFs for SciStudio.")
    parser.add_argument("--domain", default="it", help="Target corpus domain folder (default: it)")
    parser.add_argument("--skip-ingest", action="store_true", help="Download PDFs only without Chroma/span indexing")
    args = parser.parse_args()

    out_dir = SOURCE_ROOT / "data" / "raw" / args.domain
    out_dir.mkdir(parents=True, exist_ok=True)

    downloaded = []
    for arxiv_id, filename in DEMO_ARXIV_PAPERS:
        dest = out_dir / filename
        if dest.exists() and dest.stat().st_size > 10_000:
            print(f"[skip] Already exists: {dest.name}")
            downloaded.append(dest)
            continue
        url = f"https://arxiv.org/pdf/{arxiv_id}.pdf"
        print(f"[download] {url} -> {dest.name}")
        req = urllib.request.Request(url, headers={"User-Agent": "SciStudio-DemoFetcher/2.0"})
        with urllib.request.urlopen(req, timeout=60) as resp:
            dest.write_bytes(resp.read())
        downloaded.append(dest)

    if not args.skip_ingest and downloaded:
        from scripts.extract_pdf_spans import extract_spans_from_pdf
        from backend.database import SessionLocal
        db = SessionLocal()
        try:
            for pdf_path in downloaded:
                print(f"[spans] Indexing PyMuPDF bounding boxes for {pdf_path.name}...")
                extract_spans_from_pdf(str(pdf_path), args.domain, db)
        finally:
            db.close()

    print(f"Done. {len(downloaded)} open-access demo PDFs ready in {out_dir}")


if __name__ == "__main__":
    main()

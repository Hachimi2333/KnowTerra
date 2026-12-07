"""Render the local 17-page sample PDF for the tree learning project."""

import argparse
from pathlib import Path

from _common import ROOT


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pdf", type=Path)
    parser.add_argument("--chapter", choices=("representation", "traversal"), default="representation")
    parser.add_argument("--asset-dir", type=Path, default=ROOT / ".data" / "course-assets")
    args = parser.parse_args()
    try:
        import pymupdf
    except ImportError:
        parser.error("渲染原图需要 PyMuPDF，可运行 python -m pip install pymupdf。")

    project = "tree-representation" if args.chapter == "representation" else "binary-tree-traversal"
    output = args.asset_dir / project / f"{project}-slides"
    with pymupdf.open(args.pdf) as document:
        if not document.is_pdf or len(document) != 17:
            parser.error("请选择章节对应的 17 页课件 PDF。")
        output.mkdir(parents=True, exist_ok=True)
        for number, page in enumerate(document, start=1):
            page.get_pixmap(matrix=pymupdf.Matrix(2, 2), alpha=False).save(output / f"{number}.png")
    print(f"已导入 17 张课件原图：{output}")


if __name__ == "__main__":
    main()

"""Keep local images for the PDF pages cited by a generated course."""

import logging
import shutil
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory

from .schema import ProjectDefinition
from .store import MaterialRecord

logger = logging.getLogger(__name__)


def _render_with_pypdfium(destination: Path, data: bytes, missing: set[int]) -> set[int]:
    try:
        import pypdfium2 as pdfium
    except ImportError:
        return missing
    try:
        destination.mkdir(parents=True, exist_ok=True)
        doc = pdfium.PdfDocument(data)
        try:
            total = len(doc)
            for page in sorted(missing):
                if not 1 <= page <= total:
                    continue
                try:
                    pdf_page = doc[page - 1]
                    try:
                        width = max(pdf_page.get_width(), 1.0)
                        scale = min(2.5, max(1.0, 1200.0 / width))
                        bitmap = pdf_page.render(scale=scale)
                        pil_image = bitmap.to_pil()
                        pil_image.save(destination / f"{page}.png", format="PNG")
                    finally:
                        pdf_page.close()
                except Exception:
                    logger.warning("Could not render page %d with pypdfium2", page)
        finally:
            doc.close()
    except Exception:
        logger.warning("Could not open PDF document with pypdfium2")
    return {page for page in missing if not (destination / f"{page}.png").is_file()}


def render_missing_pdf_images(destination: Path, data: bytes, pages: set[int]) -> set[int]:
    missing = {page for page in pages if not (destination / f"{page}.png").is_file()}
    if not missing:
        return set()
    renderer = shutil.which("pdftoppm")
    if renderer is None:
        remaining = _render_with_pypdfium(destination, data, missing)
        if remaining:
            logger.warning("Cannot prepare PDF page images: pdftoppm is not on the server PATH")
        return remaining
    try:
        destination.mkdir(parents=True, exist_ok=True)
        with TemporaryDirectory(dir=destination) as temp:
            workspace = Path(temp)
            (workspace / "course.pdf").write_bytes(data)
            for page in sorted(missing):
                try:
                    result = subprocess.run(
                        [renderer, "-f", str(page), "-l", str(page), "-singlefile",
                         "-scale-to", "1200", "-png", "course.pdf", str(page)],
                        cwd=workspace, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=12,
                    )
                    png = workspace / f"{page}.png"
                    if result.returncode == 0 and png.is_file():
                        png.replace(destination / png.name)
                    else:
                        logger.warning("Could not render page %d (exit %d)", page, result.returncode)
                except (OSError, subprocess.TimeoutExpired):
                    logger.warning("Could not render page %d", page)
    except OSError:
        logger.warning("Could not open the PDF rendering workspace")
    return {page for page in missing if not (destination / f"{page}.png").is_file()}


def prepare_course_images(
    database: Path,
    project_id: str,
    definition: ProjectDefinition,
    materials: list[MaterialRecord],
    uploads: list[tuple[str, bytes]],
):
    selected: dict[str, set[int]] = {}
    for region in definition.regions:
        for node in region.nodes:
            for ref in node.source_refs:
                selected.setdefault(ref.material_id, set()).add(ref.page)

    asset_root = database.parent / "course-assets" / project_id
    for material, (_, data) in zip(materials, uploads, strict=True):
        if material.format != "pdf" or material.id not in selected:
            continue
        render_missing_pdf_images(asset_root / material.id, data, selected[material.id])


def remove_course_images(database: Path, project_id: str):
    root = (database.parent / "course-assets").resolve()
    target = (root / project_id).resolve()
    if target.parent == root and target.name == project_id and target.is_dir():
        shutil.rmtree(target)

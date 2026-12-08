"""Keep local images for the PDF pages cited by a generated course."""

import logging
import shutil
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory

from .schema import ProjectDefinition
from .store import MaterialRecord

logger = logging.getLogger(__name__)


def prepare_course_images(
    database: Path,
    project_id: str,
    definition: ProjectDefinition,
    materials: list[MaterialRecord],
    uploads: list[tuple[str, bytes]],
):
    renderer = shutil.which("pdftoppm")
    if renderer is None:
        logger.warning("Cannot prepare PDF page images: pdftoppm is not on the server PATH")
        return
    selected: dict[str, set[int]] = {}
    for region in definition.regions:
        for node in region.nodes:
            for ref in node.source_refs:
                selected.setdefault(ref.material_id, set()).add(ref.page)

    asset_root = database.parent / "course-assets" / project_id
    for material, (_, data) in zip(materials, uploads, strict=True):
        if material.format != "pdf" or material.id not in selected:
            continue
        destination = asset_root / material.id
        try:
            with TemporaryDirectory() as temp:
                source = Path(temp) / "course.pdf"
                source.write_bytes(data)
                destination.mkdir(parents=True, exist_ok=True)
                for page in sorted(selected[material.id]):
                    prefix = Path(temp) / str(page)
                    result = subprocess.run(
                        [renderer, "-f", str(page), "-l", str(page), "-singlefile",
                         "-scale-to", "1200", "-png", str(source), str(prefix)],
                        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=12,
                    )
                    png = prefix.with_suffix(".png")
                    if result.returncode == 0 and png.is_file():
                        shutil.move(png, destination / png.name)
                    else:
                        logger.warning("Could not render page %d for material %s (exit %d)", page, material.id, result.returncode)
        except (OSError, subprocess.TimeoutExpired):
            logger.warning("Could not render PDF pages for material %s", material.id)


def remove_course_images(database: Path, project_id: str):
    root = (database.parent / "course-assets").resolve()
    target = (root / project_id).resolve()
    if target.parent == root and target.name == project_id and target.is_dir():
        shutil.rmtree(target)

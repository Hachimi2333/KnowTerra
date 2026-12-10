import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from knowterra.course_images import render_missing_pdf_images
from knowterra.model import _domain_groups
from knowterra.schema import Node, SourceRef


def _minimal_pdf_bytes() -> bytes:
    return (
        b"%PDF-1.4\n"
        b"1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n"
        b"2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n"
        b"3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] >> endobj\n"
        b"xref\n0 4\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n"
        b"trailer << /Size 4 /Root 1 0 R >>\nstartxref\n183\n%%EOF\n"
    )


class PdfAndMediaResilienceTests(unittest.TestCase):
    def test_pypdfium2_renders_pdf_page_when_pdftoppm_missing(self):
        with tempfile.TemporaryDirectory() as tmp:
            dest = Path(tmp) / "assets"
            with patch("knowterra.course_images.shutil.which", return_value=None):
                missing = render_missing_pdf_images(dest, _minimal_pdf_bytes(), {1})
            self.assertEqual(missing, set())
            self.assertTrue((dest / "1.png").is_file())
            self.assertGreater((dest / "1.png").stat().st_size, 100)

    def test_single_chapter_domain_promotes_chapter_without_duplicate_node(self):
        ch1 = Node(id="ppt-1-ch", title="磁场与磁感应强度", summary="章一", level="chapter",
                   source_refs=[SourceRef(material_id="m1", page=1)], source_pages=[1])
        ch2 = Node(id="ppt-2-ch", title="毕奥-萨伐尔定律", summary="章二", level="chapter",
                   source_refs=[SourceRef(material_id="m2", page=1)], source_pages=[1])
        domains = _domain_groups(
            [
                {"title": "磁场与磁感应强度", "summary": "单章洲", "chapter_ids": ["ppt-1-ch"]},
                {"title": "毕奥-萨伐尔定律", "summary": "单章洲", "chapter_ids": ["ppt-2-ch"]},
            ],
            {"ppt-1-ch": ch1, "ppt-2-ch": ch2},
            "稳恒磁场",
        )
        self.assertEqual(domains, [])
        self.assertIsNone(ch1.parent_id)
        self.assertIsNone(ch2.parent_id)


if __name__ == "__main__":
    unittest.main()

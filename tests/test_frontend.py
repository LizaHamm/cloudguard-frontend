import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class FrontendTests(unittest.TestCase):

    def test_required_files(self):
        for name in ["index.html", "app.js", "style.css"]:
            self.assertTrue((ROOT / name).is_file())

    def test_login_form(self):
        html = (ROOT / "index.html").read_text(encoding="utf-8")
        self.assertIn('id="login-form"', html)

    def test_javascript_dom_references(self):
        html = (ROOT / "index.html").read_text(encoding="utf-8")
        js = (ROOT / "app.js").read_text(encoding="utf-8")

        ids = set(re.findall(r'id="([^"]+)"', html))
        references = set(re.findall(r'\$\("([^"]+)"\)', js))

        self.assertFalse(references - ids)

    def test_api_reference(self):
        js = (ROOT / "app.js").read_text(encoding="utf-8")
        self.assertIn("/api/auth/login", js)
        self.assertIn("/api/incidents", js)


if __name__ == "__main__":
    unittest.main()
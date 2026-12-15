import io
import runpy
import subprocess
import tempfile
import unittest
import zipfile
from datetime import date
from pathlib import Path
from unittest.mock import patch

script = Path(__file__).resolve().parents[1] / "scripts/refresh-faa.py"
faa = runpy.run_path(str(script))
anchor = date(2026, 11, 26)


def archive(body=b"EFF_DATE\n2026/11/26\n", name="APT_BASE.csv"):
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w") as data:
        data.writestr(name, body)
    return out.getvalue()


class TestRefresh(unittest.TestCase):
    def test_effective_dates(self):
        self.assertEqual(faa["cycle_for"](anchor), anchor)
        self.assertEqual(faa["cycle_for"](date(2026, 12, 23)), anchor)
        self.assertEqual(faa["cycle_for"](date(2026, 12, 24)), date(2026, 12, 24))
        self.assertEqual(faa["cycle_for"](date(2027, 1, 1)), date(2026, 12, 24))
        self.assertTrue(faa["url_for"](date(2026, 8, 6)).endswith("/06_Aug_2026_APT_CSV.zip"))

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.target = self.root / "src/data/faa.json"
        self.target.parent.mkdir(parents=True)
        self.target.write_text("prior data")

    def test_rejects_wrong_cycle_in_any_row_and_missing_or_unsafe_members(self):
        for payload in [archive(b"EFF_DATE\n2026/11/26\n2026/12/24\n"),
                        archive(b"EFF_DATE\n"), archive(name="../APT_BASE.csv")]:
            with self.assertRaises(ValueError):
                faa["refresh"](self.root, anchor, payload)
            self.assertEqual(self.target.read_text(), "prior data")
            self.assertFalse((self.root / "APT_BASE.csv").exists())

    def test_failed_generator_cannot_overwrite_existing_snapshot(self):
        def crash(*args, cwd, **kwargs):
            (cwd / "src/data/faa.json").write_text("partial output")
            raise subprocess.CalledProcessError(1, "build-faa-airports.py")

        with patch("subprocess.run", side_effect=crash):
            with self.assertRaises(subprocess.CalledProcessError):
                faa["refresh"](self.root, anchor, archive())
        self.assertEqual(self.target.read_text(), "prior data")

    def test_pinned_cycle_must_match_the_recorded_digest(self):
        (self.root / "scripts").mkdir()
        (self.root / "scripts/faa-source.json").write_text(
            '{"effectiveDate": "2026-11-26", "sha256": "old-digest"}'
        )
        with self.assertRaisesRegex(ValueError, "digest"):
            faa["refresh"](self.root, anchor, archive())
        self.assertEqual(self.target.read_text(), "prior data")

    def test_failed_install_restores_previously_replaced_files(self):
        def generate(*args, cwd, **kwargs):
            for name in faa["OUTPUTS"][:3]:
                (cwd / name).write_text("[]")

        # The last target is missing its parent, after the data replacements.
        with patch("subprocess.run", side_effect=generate):
            with self.assertRaises(FileNotFoundError):
                faa["refresh"](self.root, anchor, archive())
        self.assertEqual(self.target.read_text(), "prior data")
        self.assertFalse((self.root / "src/data/icao-ids.json").exists())

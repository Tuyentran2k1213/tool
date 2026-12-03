"""Run with python test/youtube_download_test.py. All cookie values are synthetic."""
import importlib.util
from pathlib import Path
import tempfile
import unittest

spec = importlib.util.spec_from_file_location("studio_youtube", Path(__file__).resolve().parents[1] / "media-worker/youtube_download.py")
worker = importlib.util.module_from_spec(spec)
spec.loader.exec_module(worker)


class TestResolution(unittest.TestCase):
    def test_short_side_caps_landscape_and_vertical_and_keeps_audio(self):
        for width, height in [(640, 360), (360, 640)]:
            self.assertTrue(worker.fits_resolution({"width": width, "height": height}, 360))
            self.assertFalse(worker.fits_resolution({"width": width, "height": height}, 240))
        self.assertTrue(worker.fits_resolution({"vcodec": "none"}, 360))
        self.assertFalse(worker.fits_resolution({"vcodec": "h264"}, 360))


class TestCookieScope(unittest.TestCase):
    def test_filters_copy_and_preserves_original(self):
        with tempfile.TemporaryDirectory() as path:
            root = Path(path)
            jar = root / "input.txt"
            original = ("# Netscape HTTP Cookie File\n"
                        ".youtube.com\tTRUE\t/\tTRUE\t0\tfixture\tlocalonly\n"
                        ".unrelated.example\tTRUE\t/\tTRUE\t0\tother\tunrelated\n")
            jar.write_text(original, encoding="utf-8")
            copy = Path(worker.youtube_cookies(jar, root))
            self.assertIn("localonly", copy.read_text())
            self.assertNotIn("unrelated", copy.read_text())
            self.assertEqual(original, jar.read_text())

    def test_rejects_unrelated_jar(self):
        with tempfile.TemporaryDirectory() as path:
            root = Path(path)
            jar = root / "test.txt"
            jar.write_text("# Netscape HTTP Cookie File\n.youtube.com.example\tTRUE\t/\tTRUE\t0\tfixture\tnone\n")
            with self.assertRaises(worker.Problem):
                worker.youtube_cookies(jar, root)


if __name__ == "__main__":
    unittest.main()

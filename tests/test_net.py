"""Downloads are checked before they are used: a wrong body is retried, never kept."""
from __future__ import annotations

import io
import shutil
import tempfile
import unittest
import zipfile
from email.message import Message
from pathlib import Path
from unittest import mock

from pipeline import cli, net
from pipeline.sources import cricsheet

ERROR_PAGE = b"<!doctype html><title>Please wait</title>"
REGISTER = b"identifier,name,key_cricinfo\nba607b88,V Kohli,253802\n"


def zip_bytes(*names: str) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        for name in names:
            zf.writestr(name, "{}")
    return buf.getvalue()


ARCHIVE = zip_bytes("1.json", "README.txt")


class Response(io.BytesIO):
    def __init__(self, url: str, body: bytes):
        super().__init__(body)
        self.url = url
        self.headers = Message()
        self.headers["Content-Type"] = "text/html"

    def geturl(self) -> str:
        return self.url


class DownloadTests(unittest.TestCase):
    def setUp(self):
        self.dir = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.dir, ignore_errors=True)
        self.bodies: list[bytes] = []
        self.requests: list[str] = []
        self.waits: list[float] = []
        for patch in (
            mock.patch.object(net, "RAW_DIR", self.dir),
            mock.patch.object(cricsheet, "RAW_DIR", self.dir),
            mock.patch.object(net, "allowed", lambda url: True),
            mock.patch.object(net, "crawl_delay", lambda url: 0),
            mock.patch.object(net, "_throttle", lambda *a: None),
            mock.patch.object(net.time, "sleep", self.waits.append),
            mock.patch.object(net.urllib.request, "urlopen", self.urlopen),
        ):
            patch.start()
            self.addCleanup(patch.stop)

    def urlopen(self, req, timeout=None):
        self.requests.append(req.full_url)
        # The last body repeats, like a site that stays broken.
        body = self.bodies.pop(0) if len(self.bodies) > 1 else self.bodies[0]
        return Response(req.full_url, body)

    def test_an_error_page_is_retried_until_the_archive_arrives(self):
        self.bodies = [ERROR_PAGE, b"", ARCHIVE]
        with self.assertLogs("pipeline.net", "WARNING") as logs:
            path = cricsheet.download_archive("test", use_cache=False, allow_mirror=False)
        self.assertEqual(path.read_bytes(), ARCHIVE)
        self.assertEqual(self.waits, [20, 40])
        self.assertIn("Please wait", logs.output[0])

    def test_a_lasting_error_page_fails_and_leaves_the_last_good_file(self):
        dest = cricsheet.archive_path("test")
        dest.parent.mkdir(parents=True)
        dest.write_bytes(ARCHIVE)
        self.bodies = [ERROR_PAGE]
        with self.assertLogs("pipeline", "WARNING"), \
                self.assertRaisesRegex(net.FetchError, "not a zip file"):
            cricsheet.download_archive("test", use_cache=False, allow_mirror=False)
        self.assertEqual(len(self.requests), net.NET.max_retries)
        self.assertEqual(dest.read_bytes(), ARCHIVE)
        self.assertEqual([p for p in self.dir.rglob("*.bin")], [])

    def test_the_fetch_command_fails_on_error_pages(self):
        self.bodies = [ERROR_PAGE]
        with self.assertLogs("pipeline", "WARNING"):
            code = cli.main(["fetch", "--refresh", "--no-mirror", "--formats", "test"])
        self.assertEqual(code, 1)

    def test_the_register_is_checked_too(self):
        self.bodies = [ERROR_PAGE, REGISTER]
        with self.assertLogs("pipeline.net", "WARNING"):
            path = cricsheet.download_register(use_cache=False)
        self.assertEqual(cricsheet.load_register(path), {"253802": "ba607b88"})

    def test_what_counts_as_a_good_file(self):
        self.assertIsNone(cricsheet.archive_problem(ARCHIVE))
        self.assertIsNone(cricsheet.register_problem(REGISTER))
        for bad in (b"", ERROR_PAGE, ARCHIVE[:-30], zip_bytes(), zip_bytes("README.txt")):
            self.assertIsNotNone(cricsheet.archive_problem(bad), bad)
        for bad in (b"", ERROR_PAGE, b"identifier,name\n"):
            self.assertIsNotNone(cricsheet.register_problem(bad), bad)


if __name__ == "__main__":
    unittest.main()

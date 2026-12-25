"""The hourly refresh's "anything new?" check (pipeline/probe.py). No internet: one test uses a local server."""
import threading
import unittest
from http.server import BaseHTTPRequestHandler, HTTPServer
from unittest import mock

from pipeline import net
from pipeline.probe import archive_url, marker, probe

FORMATS = ("test", "odi", "t20i")


def fake_head(answers):
    """A stand-in for net.head that answers from a dict keyed by URL suffix."""
    calls = []

    def head(url, **_kwargs):
        calls.append(url)
        for suffix, answer in answers.items():
            if url.endswith(suffix):
                if isinstance(answer, Exception):
                    raise answer
                return answer
        raise AssertionError(f"unexpected URL {url}")
    head.calls = calls
    return head


def headers(etag=None, modified=None, length="1000"):
    h = {"content-length": length, "content-type": "application/zip"}
    if etag:
        h["etag"] = etag
    if modified:
        h["last-modified"] = modified
    return h


class ProbeTests(unittest.TestCase):
    def test_asks_for_the_archives_the_refresh_downloads(self):
        self.assertEqual(archive_url("odi"), "https://cricsheet.org/downloads/odis_json.zip")
        head = fake_head({"tests_json.zip": headers("a"), "odis_json.zip": headers("b"),
                          "t20s_json.zip": headers("c")})
        result = probe(FORMATS, head=head)
        self.assertEqual(result["status"], "ok")
        self.assertEqual(len(head.calls), 3)
        self.assertEqual(sorted(result["archives"]), ["odis_json.zip", "t20s_json.zip", "tests_json.zip"])
        self.assertEqual(result["archives"]["odis_json.zip"],
                         {"etag": "b", "last-modified": None, "content-length": "1000"})

    def test_the_marker_changes_when_any_archive_changes(self):
        base = {"tests_json.zip": headers("a"), "odis_json.zip": headers("b"), "t20s_json.zip": headers("c")}
        first = probe(FORMATS, head=fake_head(base))["marker"]
        again = probe(FORMATS, head=fake_head(dict(base)))["marker"]
        self.assertEqual(first, again)
        for change in ({"odis_json.zip": headers("b2")},
                       {"t20s_json.zip": headers("c", length="1001")}):
            changed = probe(FORMATS, head=fake_head({**base, **change}))["marker"]
            self.assertNotEqual(first, changed)

    def test_a_last_modified_date_is_enough(self):
        date = "Thu, 24 Dec 2026 10:00:00 GMT"
        head = fake_head({"_json.zip": headers(modified=date)})
        self.assertEqual(probe(FORMATS, head=head)["status"], "ok")

    def test_no_marker_without_an_etag_or_date_on_every_archive(self):
        # A size alone could miss a change, so the workflow falls back to its daily full check.
        head = fake_head({"tests_json.zip": headers("a"), "odis_json.zip": headers(),
                          "t20s_json.zip": headers("c")})
        result = probe(FORMATS, head=head)
        self.assertEqual(result["status"], "no-validators")
        self.assertIsNone(result["marker"])
        self.assertIsNone(marker({}))

    def test_network_trouble_is_reported_not_raised(self):
        down = probe(FORMATS, head=fake_head({"_json.zip": net.FetchError("HTTP 503")}))
        self.assertEqual((down["status"], down["marker"]), ("unreachable", None))
        self.assertIn("503", down["error"])
        blocked = probe(FORMATS, head=fake_head({"_json.zip": net.Blocked("robots.txt")}))
        self.assertEqual((blocked["status"], blocked["marker"]), ("blocked", None))


class HeadRequestTests(unittest.TestCase):
    """net.head against a local server: a HEAD request, headers only, no cache."""

    def setUp(self):
        seen = self.seen = []

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *_args):
                pass

            def do_HEAD(self):
                seen.append((self.command, self.path, self.headers.get("User-Agent")))
                if self.path == "/robots.txt":
                    self.send_response(404)
                    self.end_headers()
                elif self.path == "/gone.zip":
                    self.send_response(405)
                    self.end_headers()
                else:
                    self.send_response(200)
                    self.send_header("ETag", '"abc"')
                    self.send_header("Content-Length", "1234")
                    self.end_headers()

            def do_GET(self):
                seen.append((self.command, self.path, self.headers.get("User-Agent")))
                self.send_response(404)
                self.end_headers()

        self.server = HTTPServer(("127.0.0.1", 0), Handler)
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.base = f"http://127.0.0.1:{self.server.server_port}"
        patches = [mock.patch.object(net.NET, "delay_seconds", 0.0), mock.patch.dict(net._robots, clear=True)]
        for p in patches:
            p.start()
            self.addCleanup(p.stop)
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)

    def test_sends_a_head_request_and_returns_lower_case_headers(self):
        got = net.head(f"{self.base}/odis_json.zip", retries=1)
        self.assertEqual(got["etag"], '"abc"')
        self.assertEqual(got["content-length"], "1234")
        heads = [s for s in self.seen if s[0] == "HEAD"]
        self.assertEqual([s[1] for s in heads], ["/odis_json.zip"])
        self.assertEqual(heads[0][2], net.NET.user_agent)
        # robots.txt was read first (a GET), and the archive itself was never downloaded.
        self.assertIn(("GET", "/robots.txt", net.NET.user_agent), self.seen)
        self.assertNotIn("/odis_json.zip", [s[1] for s in self.seen if s[0] == "GET"])

    def test_a_refused_head_is_a_fetch_error(self):
        with self.assertRaises(net.FetchError):
            net.head(f"{self.base}/gone.zip", retries=1)


if __name__ == "__main__":
    unittest.main()

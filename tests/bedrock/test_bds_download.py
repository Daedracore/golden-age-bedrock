import hashlib
import io
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from urllib.error import HTTPError

from bds_download import TOKEN_URL, download_bds_layer

LAYER_BYTES = b"known mock Bedrock archive"
DIGEST = hashlib.sha256(LAYER_BYTES).hexdigest()


class DownloadFixture:
    def __init__(self, outcomes):
        self.outcomes = iter(outcomes)
        self.tokens = 0
        self.bearers = []

    def __call__(self, request, *, timeout):
        if request == TOKEN_URL:
            self.tokens += 1
            return io.BytesIO(json.dumps({"token": f"test-{self.tokens}"}).encode())
        if timeout != 90:
            raise AssertionError("unexpected archive timeout")
        self.bearers.append(request.get_header("Authorization"))
        result = next(self.outcomes)
        if isinstance(result, int):
            raise HTTPError("https://example.com/blob", result, "fixture", None, None)
        return io.BytesIO(result)


class DownloadTests(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.path = Path(temp.name) / "layer.tar.gz"
        self.delays = []

    def download(self, outcomes):
        fake_open = DownloadFixture(outcomes)
        download_bds_layer(DIGEST, self.path, open_url=fake_open, pause=self.delays.append)
        return fake_open

    def test_stale_redirect_retries_with_fresh_token(self):
        fetch = self.download([400, LAYER_BYTES])
        self.assertEqual(self.path.read_bytes(), LAYER_BYTES)
        self.assertEqual(fetch.bearers, ["Bearer test-1", "Bearer test-2"])
        self.assertEqual(self.delays, [1])

    def test_transient_retry_has_a_finite_bound(self):
        with self.assertRaises(HTTPError) as error:
            self.download([503, 429, 400])
        self.assertEqual(error.exception.code, 400)
        self.assertEqual(self.delays, [1, 3])

    def test_wrong_digest_rejects_the_archive_without_retry(self):
        with self.assertRaisesRegex(RuntimeError, "checksum mismatch"):
            self.download([b"corrupt bytes"])
        self.assertEqual(self.delays, [])

    def test_permission_error_does_not_retry(self):
        with self.assertRaises(HTTPError) as error:
            self.download([403])
        self.assertEqual(error.exception.code, 403)
        self.assertEqual(self.delays, [])

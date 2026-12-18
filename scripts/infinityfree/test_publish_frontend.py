import ftplib
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from publish_frontend import retry_connection, same_asset, upload_asset, verify_assets


class MemoryFTP:
    def __init__(self, files=None, corrupt_attempts=0):
        self.files = dict(files or {})
        self.corrupt_attempts = corrupt_attempts
        self.uploads = []
        self.renames = []

    def size(self, _):
        return 0  # Simulate SIZE reporting the wrong length for intact bytes.

    def storbinary(self, cmd, stream):
        name, data = cmd.split(" ", 1)[1], stream.read()
        self.uploads.append(name)
        if len(self.uploads) <= self.corrupt_attempts:
            data = bytes([data[0] ^ 1]) + data[1:]  # Corrupt without altering the length.
        self.files[name] = data

    def retrbinary(self, cmd, callback):
        name = cmd.split(" ", 1)[1]
        if name not in self.files:
            raise ftplib.error_perm("550 file missing")
        callback(self.files[name])

    def rename(self, source, target):
        self.renames.append((source, target))
        self.files[target] = self.files.pop(source)

    def delete(self, name):
        self.files.pop(name, None)


class TransferTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.file = Path(self.tmp.name) / "effect-test.png"
        self.payload = bytes(range(256)) * 729
        self.file.write_bytes(self.payload)

    def test_resume_after_disconnect(self):
        second = self.file.with_name("second.png")
        second.write_bytes(self.payload)
        goods = [self.file, second]
        verified = set()
        existing = {f.name for f in goods}
        with patch("publish_frontend.upload_asset", side_effect=[None, ConnectionResetError()]):
            with self.assertRaises(ConnectionResetError):
                verify_assets(None, goods, existing, verified)
        self.assertEqual(verified, {self.file.name})
        with patch("publish_frontend.upload_asset") as upload:
            verify_assets(None, goods, existing, verified)
            upload.assert_called_once_with(None, second, True)
        with patch("publish_frontend.upload_asset") as upload:
            verify_assets(None, goods, {second.name}, verified)
            upload.assert_called_once_with(None, self.file, False)

    def test_uses_actual_bytes_instead_of_wrong_size(self):
        ftp = MemoryFTP({self.file.name: self.payload})
        upload_asset(ftp, self.file, exists=True)
        self.assertEqual(ftp.uploads, [])

    @patch("publish_frontend.time.sleep")
    def test_retries_same_size_corruption_before_installing(self, _):
        ftp = MemoryFTP(corrupt_attempts=1)
        upload_asset(ftp, self.file, exists=False)
        self.assertEqual(len(ftp.uploads), 2)
        self.assertEqual(len(ftp.renames), 1)
        self.assertEqual(ftp.files, {self.file.name: self.payload})

    @patch("publish_frontend.time.sleep")
    def test_never_replaces_public_asset_with_unverified_bytes(self, _):
        ftp = MemoryFTP({self.file.name: b"previous"}, corrupt_attempts=3)
        with self.assertRaisesRegex(RuntimeError, "Asset not verified"):
            upload_asset(ftp, self.file, exists=True)
        self.assertEqual(ftp.renames, [])
        self.assertEqual(ftp.files, {self.file.name: b"previous"})


class PngVerificationTests(unittest.TestCase):
    @staticmethod
    def png(rgba, size=(2, 2)):
        from PIL import Image
        from io import BytesIO
        buf = BytesIO()
        Image.new("RGBA", size, rgba).save(buf, format="PNG")
        return buf.getvalue()

    def test_png_alpha_rounding_only(self):
        src = self.png((12, 34, 56, 128))
        self.assertTrue(same_asset("one.png", src, self.png((12, 34, 56, 129))))
        self.assertFalse(same_asset("one.png", src, self.png((12, 34, 56, 130))))
        self.assertFalse(same_asset("one.png", src, self.png((13, 34, 56, 128))))
        self.assertFalse(same_asset("one.png", src, self.png((12, 34, 56, 128), (3, 2))))
        self.assertFalse(same_asset("one.js", src, self.png((12, 34, 56, 129))))


class ConnectionRetryTests(unittest.TestCase):
    @patch("publish_frontend.time.sleep")
    def test_reset_then_success(self, sleep):
        from unittest.mock import Mock
        op = Mock(side_effect=[ConnectionResetError(), "verified"])
        self.assertEqual(retry_connection(op), "verified")
        self.assertEqual(op.call_count, 2)
        sleep.assert_called_once_with(2)

    def test_content_error_not_retried(self):
        from unittest.mock import Mock
        op = Mock(side_effect=OSError("unexpected live HTML"))
        with self.assertRaisesRegex(OSError, "unexpected live HTML"):
            retry_connection(op)
        op.assert_called_once()


if __name__ == "__main__":
    unittest.main()

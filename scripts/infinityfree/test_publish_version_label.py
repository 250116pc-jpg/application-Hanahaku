import hashlib
import unittest

from publish_version_label import ANCHOR, LABEL, patch_asset, patch_index


class VersionOnlyTests(unittest.TestCase):
    def test_only_label_added_to_existing_code(self):
        src = b"prefix;" + ANCHOR + b";suffix"
        h = hashlib.sha256(src).hexdigest()
        dest = patch_asset(src, h, ANCHOR, LABEL + ANCHOR)
        self.assertEqual(dest.replace(LABEL, b""), src)
        self.assertEqual(dest.count(LABEL), 1)

    def test_unrecognized_build_is_rejected(self):
        with self.assertRaises(ValueError):
            patch_asset(ANCHOR, "wrong", ANCHOR, LABEL + ANCHOR)

    def test_no_other_index_changes(self):
        old = b"viewport-fit=cover link scenes-progress-v1.js script index-progress-v1.js keep"
        new = b"viewport-fit=cover link scenes-version-010.js script index-version-010.js keep"
        self.assertEqual(patch_index(old), new)

    def test_newer_index_is_not_downgraded(self):
        with self.assertRaises(ValueError):
            patch_index(b"viewport-fit=cover index-f51c9beba129.js")

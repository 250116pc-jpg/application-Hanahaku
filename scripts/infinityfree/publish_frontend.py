
"""Publish only the built frontend. Never delete existing public files."""
import argparse, ftplib, hashlib, io, os, re, ssl, time, uuid
from pathlib import Path

HOST = "ftpupload.net"
ROOT = "/htdocs"
SITE = "https://flowerlink.42web.io/"
TRANSIENT = (ConnectionError, TimeoutError, EOFError, ssl.SSLEOFError, ftplib.error_temp)
VALID_ASSET = re.compile(r"[A-Za-z0-9][A-Za-z0-9_.-]+")
INDEX_ENTRY = re.compile(rb'assets/index-(?:progress-v1|mobile-v1|fast2|version-010|[0-9a-f]{12}-[A-Za-z0-9_-]+)\.js')
RANGES = {".js": 1_000_000, ".css": 1_000_000}
def assets_from(site: Path):
    site = site.resolve()
    index = site / "index.html"
    assets = site / "assets"
    if not index.is_file() or index.is_symlink() or not assets.is_dir() or assets.is_symlink():
        raise ValueError("Missing release index/assets")
    goods = sorted(assets.iterdir())
    for f in goods:
        if f.is_symlink() or not f.is_file() or not VALID_ASSET.fullmatch(f.name):
            raise ValueError(f"Unexpected asset: {f.name}")
        if not 0 < f.stat().st_size < RANGES.get(f.suffix, 10_000_000):
            raise ValueError(f"Invalid asset size: {f.name}")
    text = index.read_bytes()
    if not INDEX_ENTRY.search(text) or b"viewport-fit=cover" not in text:
        raise ValueError("Refusing frontend without the mobile release entry")
    if not any(b"scene-loading-meter" in f.read_bytes() for f in goods if f.suffix == ".js"):
        raise ValueError("Refusing frontend without the loading progress bar")
    return text, goods

def read(ftp, name):
    out = io.BytesIO()
    ftp.retrbinary(f"RETR {name}", out.write)
    return out.getvalue()

def same_asset(name, expected, actual):
    if actual == expected:
        return True
    if not name.lower().endswith(".png") or len(actual) >= 10_000_000:
        return False
    # This host may re-encode PNGs and round alpha by one level.
    from PIL import Image, ImageChops, UnidentifiedImageError
    try:
        with Image.open(io.BytesIO(expected), formats=["PNG"]) as source, Image.open(
            io.BytesIO(actual), formats=["PNG"]
        ) as remote:
            if source.size != remote.size or source.n_frames != 1 or remote.n_frames != 1:
                return False
            if any(source.info.get(k) != remote.info.get(k) for k in (
                "icc_profile", "gamma", "chromaticity", "srgb", "exif"
            )):
                return False
            diff = ImageChops.difference(source.convert("RGBA"), remote.convert("RGBA"))
            extrema = diff.getextrema()
            return all(upper == 0 for _, upper in extrema[:3]) and extrema[3][1] <= 1
    except (OSError, ValueError, UnidentifiedImageError, Image.DecompressionBombError):
        return False



def upload_asset(ftp, file, exists, attempts=3):
    """Verify downloaded bytes; FTP SIZE is not proof that an upload is intact."""
    data = file.read_bytes()
    if exists:
        try:
            if same_asset(file.name, data, read(ftp, file.name)):
                return
        except ftplib.error_perm as exc:
            if not str(exc).startswith("550"):
                raise

    for attempt in range(1, attempts + 1):
        # Stage the upload under the same extension so host file rules still apply.
        stage = f"upload-{uuid.uuid4().hex}{file.suffix}"
        try:
            ftp.storbinary(f"STOR {stage}", io.BytesIO(data))
            uploaded = read(ftp, stage)
            if not same_asset(file.name, data, uploaded):
                raise OSError(
                    f"Transfer verification failed for {file.name}: "
                    f"expected {len(data)} bytes, got {len(uploaded)}; content did not match"
                )
            ftp.rename(stage, file.name)
            stage = None
            if not same_asset(file.name, data, read(ftp, file.name)):
                raise OSError(f"Published asset content mismatch: {file.name}")
            return
        except TRANSIENT:
            raise
        except (ftplib.error_perm, OSError) as exc:
            if attempt == attempts:
                raise RuntimeError(f"Asset not verified after {attempts} attempts: {file.name}") from exc
            print(f"Retrying asset {file.name} ({attempt + 1}/{attempts}): {exc}", flush=True)
            time.sleep(attempt)
        finally:
            # Only the unique temporary name is removable, never an existing public file.
            if stage is not None:
                try:
                    ftp.delete(stage)
                except ftplib.all_errors:
                    pass


def retry_connection(operation, attempts=4):
    """Restart the FTP session after a transient transport failure only."""
    for attempt in range(1, attempts + 1):
        try:
            return operation()
        except TRANSIENT as exc:
            if attempt == attempts:
                raise
            print(f"FTPS connection interrupted ({type(exc).__name__}); reconnecting {attempt + 1}/{attempts}.", flush=True)
            time.sleep(min(2 ** attempt, 15))



def verify_assets(ftp, goods, existing, verified):
    """Resume only byte-verified files from this release and this process."""
    for file in goods:
        if file.name in verified and file.name in existing:
            continue
        verified.discard(file.name)
        upload_asset(ftp, file, file.name in existing)
        verified.add(file.name)
        if len(verified) % 50 == 0 or len(verified) == len(goods):
            print(f"Verified {len(verified)}/{len(goods)} assets.", flush=True)


def main():
    p = argparse.ArgumentParser()
    p.add_argument("site", type=Path)
    p.add_argument("--publish", action="store_true")
    p.add_argument("--backup", type=Path, default=Path("previous-index.html"))
    args = p.parse_args()
    html, goods = assets_from(args.site)
    print(f"Checked {len(goods)} frontend assets; PHP and database excluded.")
    if not args.publish:
        return
    user, password = os.environ.get("FLOWERLINK_FTP_USER", ""), os.environ.get("FLOWERLINK_FTP_PASSWORD", "")
    if not re.fullmatch(r"if0_\d+", user) or not password or any(c in password for c in "\r\n"):
        raise ValueError("Set the two FLOWERLINK_FTP_* Actions secrets first.")
    original = None
    verified = set()

    def publish_session():
        nonlocal original
        with ftplib.FTP_TLS(context=ssl.create_default_context(), timeout=40) as ftp:
            ftp.connect(HOST, 21)
            ftp.login(user, password)
            ftp.prot_p()
            ftp.cwd(ROOT)
            old = read(ftp, "index.html")
            if not INDEX_ENTRY.search(old) or "フラワーリンク".encode() not in old:
                raise ValueError("The live index was not recognized; no files were uploaded.")
            if original is None:
                original = old
                args.backup.write_bytes(original)
            elif old != original and old != html:
                raise RuntimeError("Live index changed between connections; refusing to replace it.")
            if old == html:
                return  # A reset may have interrupted verification after the atomic rename.
            ftp.cwd("assets")
            try:
                existing = {name for name, details in ftp.mlsd() if details.get("type") == "file"}
            except ftplib.error_perm:
                existing = set()
            verify_assets(ftp, goods, existing, verified)
            ftp.cwd(ROOT)
            if read(ftp, "index.html") != old:
                raise RuntimeError("Live index changed during the upload. Asset files were added; index left alone.")
            candidate = "index-next-" + hashlib.sha256(html).hexdigest()[:16] + ".html"
            ftp.storbinary(f"STOR {candidate}", io.BytesIO(html))
            if read(ftp, candidate) != html:
                raise IOError("Index candidate did not match. The live index was left alone.")
            # Atomic server rename: if overwrite isn't supported, stop rather than deleting the live file.
            ftp.rename(candidate, "index.html")
            if read(ftp, "index.html") != html:
                raise IOError("Could not verify the deployed index.")

    retry_connection(publish_session, attempts=12)
    print("Verified /htdocs/index.html over FTPS.", SITE)

if __name__ == "__main__":
    main()

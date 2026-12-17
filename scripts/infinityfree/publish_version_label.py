"""Deploy only the version text on the verified currently live game."""
import ftplib
import hashlib
import io
import os
from pathlib import Path
import ssl

from publish_frontend import HOST, ROOT, read, retry_connection

OLD_ENTRY = "index-progress-v1.js"
OLD_SCENES = "scenes-progress-v1.js"
NEW_ENTRY = "index-version-010.js"
NEW_SCENES = "scenes-version-010.js"
ENTRY_SHA = "b5ca5e8403bd5db9d809d18a03d4dfcbdd3b753d26375e26ee83b63b73182a21"
SCENES_SHA = "65b685bd4851aef50a9eb5dba993a67cb3e43f302f511316dd46702aab9704dc"
ANCHOR = b"let n=this.add.graphics().lineStyle(1,11632702);n.lineBetween(152,140,1126,140)"
LABEL = 'this.text(t,1126,96,`バージョン：Ver. 0.1.0`,22).setOrigin(1,.5);'.encode()


def replace_once(data, old, new):
    if data.count(old) != 1:
        raise ValueError("Unexpected live file; refusing to overwrite a different release.")
    return data.replace(old, new, 1)


def patch_asset(data, expected, old, updated):
    if hashlib.sha256(data).hexdigest() != expected:
        raise ValueError("Live asset differs from the tested baseline.")
    return replace_once(data, old, updated)


def patch_index(data):
    if b"viewport-fit=cover" not in data:
        raise ValueError("The live game index differs from the tested baseline.")
    return replace_once(
        replace_once(data, OLD_ENTRY.encode(), NEW_ENTRY.encode()),
        OLD_SCENES.encode(), NEW_SCENES.encode()
    )


def install(ftp, name, data):
    try:
        old = read(ftp, name)
    except ftplib.error_perm as e:
        if not str(e).startswith("550"):
            raise
    else:
        if old == data:
            return
        raise ValueError(f"Different file already exists: {name}")
    ftp.storbinary("STOR " + name, io.BytesIO(data))
    if read(ftp, name) != data:
        raise OSError(f"Content did not match after uploading {name}.")


def publish_version():
    user, password = os.environ["FLOWERLINK_FTP_USER"], os.environ["FLOWERLINK_FTP_PASSWORD"]
    if user != "if0_43707737" or not password:
        raise ValueError("Incorrect production environment.")
    previous = target = None

    def session():
        nonlocal previous, target
        with ftplib.FTP_TLS(context=ssl.create_default_context(), timeout=40) as ftp:
            ftp.connect(HOST, 21)
            ftp.login(user, password)
            ftp.prot_p()
            ftp.cwd(ROOT)
            live = read(ftp, "index.html")
            if previous is None:
                target = patch_index(live)
                previous = live
                Path("previous-index.html").write_bytes(previous)
            elif live == target:
                return
            elif live != previous:
                raise ValueError("Live index changed during reconnect.")
            ftp.cwd("assets")
            old_entry = read(ftp, OLD_ENTRY)
            old_scenes = read(ftp, OLD_SCENES)
            replacement = patch_asset(old_scenes, SCENES_SHA, ANCHOR, LABEL + ANCHOR)
            loader = patch_asset(old_entry, ENTRY_SHA, OLD_SCENES.encode(), NEW_SCENES.encode())
            install(ftp, NEW_SCENES, replacement)
            install(ftp, NEW_ENTRY, loader)
            ftp.cwd(ROOT)
            stage = "index-version-" + hashlib.sha256(target).hexdigest()[:16] + ".html"
            install(ftp, stage, target)
            if read(ftp, "index.html") != previous:
                raise ValueError("Another release changed the page. Index left alone.")
            ftp.rename(stage, "index.html")
            if read(ftp, "index.html") != target:
                raise OSError("Could not verify the updated index.")

    retry_connection(session)
    print("Verified deployment of version label only.")


if __name__ == "__main__":
    publish_version()

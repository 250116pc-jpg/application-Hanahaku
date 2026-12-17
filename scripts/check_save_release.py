"""One-time release for the empty manual save slot fix."""
import ftplib
import hashlib
import io
import os
from pathlib import Path
import ssl
import sys
import uuid

OLD = "d44ada4a009052fa2122c0042f67857fcf92db490640546dcbc0f22b5a4780a8"
NEW = "f9b2e3872cb93ef20683e4cc3e4f61e8d2668f865155da695f3749a03dc5c574"
TARGET = "save-slots.php"


def digest(data):
    return hashlib.sha256(data.replace(b"\r\n", b"\n").strip()).hexdigest()


def read(ftp, name):
    buf = io.BytesIO()
    ftp.retrbinary("RETR " + name, buf.write)
    return buf.getvalue()


def update(ftp, action, data):
    ftp.cwd("/htdocs/php/stage")
    old = read(ftp, TARGET)
    if digest(old) not in (OLD, NEW):
        raise ValueError("Unknown live version. Check changes before publishing.")
    backup = Path("previous.php")
    if action == "backup":
        backup.write_bytes(old)
        return
    if action != "publish" or old != backup.read_bytes():
        raise ValueError("Live version changed.")
    if digest(old) == NEW:
        print("Already updated.")
        return
    temp = "save-slots-" + uuid.uuid4().hex + ".php"
    ftp.storbinary("STOR " + temp, io.BytesIO(data))
    try:
        if read(ftp, temp) != data or read(ftp, TARGET) != old:
            raise ValueError("File changed before rename.")
        ftp.rename(temp, TARGET)
    except Exception:
        ftp.delete(temp)
        raise
    if read(ftp, TARGET) != data:
        raise IOError("Check live file against the saved backup.")
    print("Verified /htdocs/php/stage/save-slots.php")


if __name__ == "__main__":
    data = Path("candidate.php").read_bytes()
    if digest(data) != NEW:
        raise ValueError("Unexpected local version.")
    if len(sys.argv) == 1:
        print("Verified save fix. No connection made.")
        sys.exit(0)
    user = os.environ["FLOWERLINK_FTP_USER"]
    password = os.environ["FLOWERLINK_FTP_PASSWORD"]
    if user != "if0_43707737" or not password:
        raise ValueError("Check flowerlink-production settings.")
    with ftplib.FTP_TLS(context=ssl.create_default_context(), timeout=30) as ftp:
        ftp.connect("ftpupload.net", 21)
        ftp.login(user, password)
        ftp.prot_p()
        update(ftp, sys.argv[1], data)

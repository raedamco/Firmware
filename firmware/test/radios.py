"""Compile the radio paths using disposable settings in an isolated copy.

The ordinary build intentionally leaves network settings blank. Its optimizer
can strip radio code. This smoke test also catches missing link dependencies.
It never uploads to a device or opens a radio connection.
"""
from pathlib import Path
import secrets
import shutil
import subprocess
import tempfile
import uuid

root = Path(__file__).resolve().parents[2]
with tempfile.TemporaryDirectory(prefix="raedam-") as folder:
    work = Path(folder)
    shutil.copy(root / "platformio.ini", work)
    shutil.copytree(root / "src", work / "src")
    src = work / "firmware" / "src"
    shutil.copytree(
        root / "firmware" / "src", src,
        ignore=shutil.ignore_patterns("raedam.local.h"),
    )
    settings = (src / "local.example.h").read_text()
    for name, value in {
        "networkName": "bench",
        "networkPassphrase": secrets.token_urlsafe(16),
        "udpHost": "192.0.2.1",
        "blePeer": "02:00:00:00:00:01",
        "bleServiceId": str(uuid.uuid4()),
        "bleCharacteristicId": str(uuid.uuid4()),
    }.items():
        placeholder = f'{name}[] = ""'
        if placeholder not in settings:
            raise ValueError(f"Missing setting {name}")
        settings = settings.replace(placeholder, f'{name}[] = "{value}"')
    (src / "raedam.local.h").write_text(settings)
    subprocess.run(["pio", "run", "-j", "4"], cwd=work, check=True)

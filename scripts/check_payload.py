"""Check an installed or extracted release against the tagged build inputs."""
from pathlib import Path
import sys
from tempfile import TemporaryDirectory

from stage import VERSION, payload


def files(root):
    return {p.relative_to(root) for p in root.rglob("*") if p.is_file()}


def check(app, platform):
    if (app / ".env").exists() or (app / "data").exists():
        raise SystemExit("Unexpected user configuration in package")
    with TemporaryDirectory() as tmp:
        reference = Path(tmp)
        payload(reference, windows=platform == "windows")
        if files(reference / "static/dist") != files(app / "static/dist"):
            raise SystemExit("Web asset inventory mismatch")
        expected = files(reference)
        for name in sorted(expected):
            if (reference / name).read_bytes() != (app / name).read_bytes():
                raise SystemExit(f"Package mismatch: {name}")
        print(f"PASS payload {platform} {VERSION}: {len(expected)} files")


if __name__ == "__main__":
    check(Path(sys.argv[1]), sys.argv[2])

"""Offline v4 migration rehearsal; only writes to a temporary directory.

Usage: python scripts/check_profile_upgrade.py /path/to/account/state.json
Never start the scheduler, run pending jobs or output account content.
"""
from pathlib import Path
from statistics import median
import argparse
import json
import shutil
import sys
import tempfile
import time

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import profile_store


def duration(fn):
    samples = []
    for _ in range(10):
        start = time.perf_counter()
        fn()
        samples.append((time.perf_counter() - start) * 1000)
    return round(median(samples), 3)


def rehearse(source):
    with tempfile.TemporaryDirectory() as folder:
        legacy = Path(folder) / "state.json"
        shutil.copyfile(source, legacy)
        db = legacy.with_name("zhike.db")
        raw = legacy.read_bytes()
        original = json.loads(raw)
        start = time.perf_counter()
        migrated = profile_store.load(db, {})
        elapsed = (time.perf_counter() - start) * 1000
        restored = profile_store.read(db)
        if (original != migrated or original != restored
                or list(original["items"]) != list(restored["items"])
                or legacy.read_bytes() != raw):
            raise ValueError("Migration changed data")
        board = profile_store.read(db, dashboard=True)
        if any(original.get(k) != v for k, v in board.items()) or "items" in board:
            raise ValueError("Summary projection mismatch")
        return dict(resources=len(restored["items"]), migration_ms=round(elapsed, 3),
                    v4_dashboard_read_ms=duration(lambda: json.loads(legacy.read_text("utf8"))),
                    v5_dashboard_read_ms=duration(lambda: profile_store.read(db, dashboard=True)))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("snapshot", type=Path)
    print(json.dumps(rehearse(parser.parse_args().snapshot)))

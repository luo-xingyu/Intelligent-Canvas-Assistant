"""Account-local course cache. Never operate on downloads, notes or drafts."""
from pathlib import Path
import os
import re

import requests

import connections


def cache(s, d):
    profile = s.root.name
    if d.get("op") == "offline":
        if not s.client or d.get("profile") != profile:
            raise ValueError("请先连接自己的 Canvas 账号")
        connections.save({"OFFLINE_PROFILE": profile if d.get("enabled") is True else ""})
    if d.get("op") == "clear" and (
        not s.client or d.get("confirm") is not True or d.get("profile") != profile
    ):
        raise ValueError("请确认清理范围")
    groups = {}
    for x in list(s.items.values()):
        if x["kind"] != "f" or not re.fullmatch("[a-f0-9]{24}", x.get("rev", "")):
            continue
        p = s.root / x["rev"]
        if not p.is_file() or p.is_symlink():
            continue
        if d.get("op") == "clear" and x["course"] == d.get("course"):
            p.unlink()
            continue
        g = groups.setdefault(x["course"], {"count": 0, "size": 0})
        g["count"] += 1
        g["size"] += p.stat().st_size
    return dict(groups=groups, offline=os.getenv("OFFLINE_PROFILE") == profile)


def open_service(factory):
    try:
        obj = factory()
        obj.sync()
        return obj
    except (requests.ConnectionError, requests.Timeout):
        profile = os.getenv("OFFLINE_PROFILE", "")
        if os.getenv("MODE") != "live" or not re.fullmatch("live-[A-Za-z0-9_.-]+-[0-9]+", profile):
            raise
        path = Path("data") / profile
        if not (path / "state.json").is_file() or path.is_symlink():
            raise
        obj = factory(path)
        obj.offline = True
        return obj

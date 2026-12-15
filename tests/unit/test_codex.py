"""Exercise Codex registration with a disposable CLI profile, never the real one."""

import json
from pathlib import Path
import subprocess

import pytest

import codex_bridge as bridge


@pytest.mark.skipif(not bridge.cli(), reason="Codex CLI not installed")
def test_disposable_mcp_registration(tmp_path, monkeypatch):
    monkeypatch.setenv("CODEX_HOME", str(tmp_path))
    assert bridge.registration() == "missing"
    assert bridge.manage(dict(op="add", confirm=True))["registration"] == "connected"
    assert (tmp_path / "config.toml").is_file()
    assert bridge.manage(dict(op="remove", confirm=True))["registration"] == "missing"


def test_read_only_question(tmp_path, monkeypatch):
    monkeypatch.setattr(bridge, "cli", lambda: ["codex"])
    monkeypatch.setattr(
        bridge, "command", lambda *args: subprocess.CompletedProcess(args, 0)
    )
    monkeypatch.setenv("CANVAS_TOKEN", "private-canvas-credential")
    monkeypatch.setenv("API_KEY", "private-model-credential")
    folders = []

    class Process:
        returncode = 0

        def __init__(self, args, cwd, env, **kw):
            assert args[:2] == ["codex", "exec"]
            assert args[args.index("--sandbox") + 1] == "read-only"
            assert "--ephemeral" in args and "--ignore-user-config" in args
            assert "shell_tool" in args and args[-1] == "-"
            assert "CANVAS_TOKEN" not in env and "API_KEY" not in env
            self.path = Path(args[args.index("-o") + 1])
            assert self.path.parent == Path(cwd)
            folders.append(Path(cwd))

        def communicate(self, prompt, timeout):
            data = json.loads(prompt.decode().split("\n", 1)[1])
            assert data["question"] == "截止时间？"
            assert data["sources"][0]["text"] == "材料" * 800
            self.path.write_text("明天 [1]", "utf8")
            return None, b""

    monkeypatch.setattr(bridge.subprocess, "Popen", Process)
    refs = [dict(name="通知", location="公告", text="材料" * 900)]
    assert bridge.answer("截止时间？", refs, "demo") == "明天 [1]"
    assert not folders[0].exists() and "demo" not in bridge.running


def test_windowless_backend_starts_mcp_with_standard_streams(monkeypatch, tmp_path):
    monkeypatch.delenv("ZHIKE_START", raising=False)
    monkeypatch.setattr(bridge.sys, "executable", str(tmp_path / "pythonw.exe"))
    assert bridge.server()["command"] == str(tmp_path / "python.exe")

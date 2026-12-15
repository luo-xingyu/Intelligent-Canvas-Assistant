"""Offline protocol fixtures; never submit to Canvas or write to cloud storage."""

from types import SimpleNamespace
import hashlib
import requests
import pytest
import downloads, school, updater


class Reply:
    def __init__(self, code=200, data=b"", headers=None, payload=None):
        self.status_code = code
        self.headers = headers or {}
        self.content = data
        self.payload = payload

    def __enter__(self):
        return self

    def __exit__(self, *a):
        pass

    def raise_for_status(self):
        if self.status_code >= 400:
            raise requests.HTTPError()

    def json(self):
        return self.payload

    def iter_content(self, n):
        for i in range(0, len(self.content), n):
            yield self.content[i : i + n]


@pytest.mark.parametrize("response", [200, 206, 416])
def test_resume(monkeypatch, tmp_path, response):
    target = tmp_path / "file.part"
    data = b"abc" * 160000
    calls = []

    def get(url, headers, **kwargs):
        calls.append(headers)
        if len(calls) == 2:
            assert headers["If-Range"] == '"v1"' and headers["Range"] == "bytes=262144-"
            if response == 206:
                return Reply(
                    206,
                    data[262144:],
                    {"Content-Range": "bytes 262144-479999/480000", "ETag": '"v1"'},
                )
            if response == 416:
                return Reply(416)
        return Reply(200, data, {"ETag": '"v1"', "Content-Length": str(len(data))})

    monkeypatch.setattr(requests, "get", get)

    def stop(n):
        if n:
            raise InterruptedError()

    with pytest.raises(InterruptedError):
        downloads.fetch("https://fixture", target, stop)
    downloads.fetch("https://fixture", target, lambda n: None)
    assert target.read_bytes() == data


def test_wrong_offset(monkeypatch, tmp_path):
    monkeypatch.setattr(
        requests,
        "get",
        lambda *a, **kw: Reply(206, b"ab", {"Content-Range": "bytes 2-3/4"}),
    )
    with pytest.raises(ValueError):
        downloads.fetch("https://fixture", tmp_path / "x", lambda n: None)


def test_pan_listing(monkeypatch):
    pages = iter(
        [
            dict(contents=[dict(type="dir", name="课件")], nextMarker="a+/"),
            dict(contents=[dict(type="file", name="1.txt")]),
        ]
    )
    monkeypatch.setattr(school, "cloud_request", lambda *a: next(pages))
    rows = school.listing("pan", "实验")
    assert rows[0]["folder"] and rows[0]["id"] == "实验/课件" and not rows[1]["folder"]


def test_upload(monkeypatch):
    calls = []

    def cloud(method, kind, path, params, **kw):
        calls.append((path, params))
        return dict(
            domain="pan.sjtu.edu.cn",
            path="/obj",
            uploadId="id",
            confirmKey="done",
            parts={"1": {"headers": {}}, "2": {"headers": {}}},
        )

    parts = []

    def put(url, **kw):
        parts.append(len(kw["data"]))
        return Reply()

    monkeypatch.setattr(school, "cloud_request", cloud)
    monkeypatch.setattr(requests, "put", put)
    s = SimpleNamespace(
        get=lambda *a: {"name": "讲义.pdf"}, file=lambda i: b"x" * (4 * 1024 * 1024 + 1)
    )
    school.upload(s, "资料", "f1")
    assert calls[0][0] == "资料/讲义.pdf" and calls[-1][0] == "done"
    assert calls[-1][1]["conflict_resolution_strategy"] == "rename"
    assert parts == [4194304, 1]


def test_record_batch(tmp_path, monkeypatch):
    import time

    monkeypatch.setattr(school, "root", lambda s: tmp_path)
    monkeypatch.setattr(school, "tracks", lambda key: ["a", "b"])
    monkeypatch.setattr(
        school,
        "video_api",
        lambda *a, **kw: dict(beforeAssemblyList=[dict(bg=1111, ed=2400, res="示例")]),
    )
    monkeypatch.setattr(downloads, "fetch", lambda u, p, f: p.write_bytes(u.encode()))
    school.batch(None, [dict(id=str(i), name="课") for i in [1, 2]], ["录像", "字幕"])
    for _ in range(100):
        if all(x["state"] == "已保存" for x in school.jobs):
            break
        time.sleep(0.02)
    assert len(list(tmp_path.rglob("*.mp4"))) == 4
    assert len(list(tmp_path.rglob("*.srt"))) == 2
    assert "00:00:01,111" in next(tmp_path.rglob("*.srt")).read_text("utf8")


@pytest.mark.parametrize("valid", [False, True])
def test_update_verified_only(monkeypatch, tmp_path, valid):
    data = b"test"
    file = "ZhiKe-x64.msi"
    url = f"https://github.com/{updater.REPO}/releases/download/v3.2.0/{file}"
    release = dict(
        tag_name="v3.2.0",
        assets=[
            dict(
                name=file,
                browser_download_url=url,
                size=4,
                digest="sha256:" + hashlib.sha256(data).hexdigest(),
            )
        ],
    )
    monkeypatch.setattr(updater, "target", lambda: file)
    monkeypatch.setattr(updater.tempfile, "mkdtemp", lambda **kw: str(tmp_path))
    monkeypatch.setattr(
        requests,
        "get",
        lambda u, **kw: (
            Reply(payload=release)
            if u == updater.URL
            else Reply(data=data if valid else b"fake")
        ),
    )
    commands = []
    monkeypatch.setattr(updater.subprocess, "Popen", commands.append)
    assert updater.check("3.1.0")["file"] == file
    if valid:
        updater.check("3.1.0", "v3.2.0")
        assert commands[0][:2] == ["msiexec.exe", "/i"]
    else:
        with pytest.raises(ValueError):
            updater.check("3.1.0", "v3.2.0")
        assert not commands


def test_private_release(monkeypatch):
    monkeypatch.setattr(requests, "get", lambda *a, **kw: Reply(404))
    monkeypatch.setattr(
        updater, "github", lambda *args: b'{"tag_name":"v3.1.0","assets":[]}'
    )
    assert "最新版本" in updater.check("3.1.0")["message"]

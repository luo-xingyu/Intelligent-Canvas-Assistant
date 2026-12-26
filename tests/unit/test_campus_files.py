import pytest
import app
import campus_files as cloud
import school


class Stream:
    status_code = 206
    headers = {"Content-Range": "bytes 0-2/20", "Content-Length": "3"}

    def __enter__(self):
        return self

    def __exit__(self, *args):
        self.close()

    def close(self):
        pass

    def iter_content(self, n):
        yield b"abc"


@pytest.mark.parametrize("path", ["", "/", "a/../b", "a//b", "./x", "a\\b"])
def test_invalid_cloud_path(path):
    with pytest.raises(ValueError):
        cloud.valid(path)


def test_ticket_bound_to_session_and_range(monkeypatch):
    monkeypatch.setattr(school, "sessions", {"video": "old"})
    calls = []

    def remote(url, span):
        calls.append(span)
        return Stream()

    monkeypatch.setattr(cloud, "remote", remote)
    url = cloud.ticket("video", "https://v.sjtu.edu.cn/test.mp4")
    client = app.app.test_client()
    r = client.get(url, headers={"Range": "bytes=0-2"})
    assert calls == ["bytes=0-2"] and r.status_code == 206 and r.data == b"abc"
    assert r.headers["Content-Range"] == "bytes 0-2/20"
    school.sessions["video"] = "other"
    assert client.get(url).status_code == 403


def test_download_preserves_existing(monkeypatch, tmp_path):
    monkeypatch.setattr(cloud, "root", lambda s: tmp_path)
    monkeypatch.setattr(cloud, "source", lambda p: "url")
    monkeypatch.setattr(cloud, "remote", lambda u: Stream())
    (tmp_path / "课件.pdf").write_bytes(b"old")
    r = cloud.handle(None, dict(op="download", path="资料/课件.pdf", confirm=True))
    assert (tmp_path / r["name"]).read_bytes() == b"abc"
    assert (tmp_path / "课件.pdf").read_bytes() == b"old"


def test_upload_and_mkdir_require_confirmation(monkeypatch):
    monkeypatch.setattr(
        school, "cloud_request", lambda *a, **kw: pytest.fail("unexpected write")
    )
    for d in (
        dict(op="mkdir", name="云盘"),
        dict(op="download", path="a"),
        dict(op="mkdir", name="../b", confirm=True),
    ):
        with pytest.raises((KeyError, ValueError)):
            cloud.handle(None, d)
    assert (
        app.app.test_client()
        .post("/api/panUpload", headers={"X-Canvas": "local"}, data={"confirm": "no"})
        .status_code
        == 400
    )


def test_capacity_and_name(monkeypatch):
    monkeypatch.setattr(school, "sessions", {"pan": {"quota": 2000}})
    monkeypatch.setattr(school, "cloud_request", lambda *a, **kw: dict(size="42"))
    assert cloud.handle(None, {"op": "capacity"}) == dict(used=42, total=2000)
    assert cloud.handle(
        None, dict(op="mkdir", folder="课件", name="第一章", confirm=True)
    ) == dict(path="课件/第一章")


def test_archive_checks_account_revision_and_session(monkeypatch, tmp_path):
    from types import SimpleNamespace

    s = SimpleNamespace(root=tmp_path, get=lambda *_: {"rev": "v1"})
    monkeypatch.setitem(school.sessions, "pan", {"spaceId": "A"})
    d = dict(site="pan", op="upload", id="f1", confirm=True, folder="demo",
             expectedProfile=tmp_path.name, expectedSpace="A", expectedRev="v1")

    def switch(*_):
        school.sessions["pan"] = {"spaceId": "B"}
        school.auth("pan")

    monkeypatch.setattr(school, "upload", switch)
    for key in ("expectedProfile", "expectedSpace", "expectedRev"):
        with pytest.raises(ValueError, match="已变更"):
            school.handle(s, {**d, key: "different"})
    with pytest.raises(ValueError, match="已切换"):
        school.handle(s, d)
    assert school.auth("pan")["spaceId"] == "B"


def test_organize_never_overwrites(monkeypatch):
    monkeypatch.setitem(school.sessions, "pan", {"spaceId": "A"})
    monkeypatch.setattr(school, "listing", lambda *_: [{"id": "b.txt"}])
    args = dict(op="move", path="a.txt", destination="b.txt", expectedSpace="A", confirm=True)
    with pytest.raises(ValueError, match="目标已存在"):
        cloud.organize(args)
    with pytest.raises(ValueError):
        cloud.organize(dict(args, confirm=False))
    with pytest.raises(ValueError):
        cloud.organize(dict(args, destination="a.txt/x"))


@pytest.mark.parametrize("etag,offset", [("old", 3), ("new", 0)])
def test_resume_only_same_revision(tmp_path, monkeypatch, etag, offset):
    from types import SimpleNamespace
    from uuid import uuid4

    key = str(uuid4())
    folder = tmp_path / "pan-pending" / key
    folder.mkdir(parents=True)
    (folder / "source.json").write_text('{"file":["s","a.pdf"],"etag":"old"}')
    (folder / "partial").write_bytes(b"abc")
    monkeypatch.setattr(cloud, "root", lambda s: tmp_path)
    monkeypatch.setattr(cloud, "source", lambda x: x)
    monkeypatch.setattr(school, "auth", lambda site: {"spaceId": "s"})

    def remote(url, span=None):
        item = Stream()
        item.status_code = 206 if span else 200
        item.headers = {"ETag": etag, "Content-Range": "bytes 3-5/6"}
        item.iter_content = lambda size: [b"def" if span else b"xyzdef"]
        return item

    monkeypatch.setattr(cloud, "remote", remote)
    result = cloud.resume_download(SimpleNamespace(root=tmp_path), "a.pdf", key)
    assert result["resumed"] == offset
    assert (tmp_path / "a.pdf").read_bytes() == (b"abcdef" if offset else b"xyzdef")


def test_expired_pan_session(monkeypatch):
    from types import SimpleNamespace

    session = dict(libraryId="demo", spaceId="demo", accessToken="fixture")
    monkeypatch.setattr(school, "sessions", {"pan": session})
    monkeypatch.setattr(school, "states", {"pan": "已连接"})
    monkeypatch.setattr(school.requests, "request", lambda *a, **kw: SimpleNamespace(status_code=401))
    with pytest.raises(ValueError, match="已过期"):
        school.cloud_request("GET", "directory", "", {})
    assert "pan" not in school.sessions
    assert "已过期" in school.states["pan"]


def test_course_directory_idempotent_and_scoped(monkeypatch, tmp_path):
    from types import SimpleNamespace

    item = dict(cid=3, course="课/程")
    s = SimpleNamespace(root=tmp_path, s={"terms": {"3": "春季"}}, get=lambda *_: item)
    dirs = {}
    monkeypatch.setitem(school.sessions, "pan", {"spaceId": "A"})
    monkeypatch.setattr(school, "listing", lambda _, folder: dirs.get(folder, []))

    def create(method, kind, path, *args, **kwargs):
        parent, _, name = path.rpartition("/")
        dirs.setdefault(parent, []).append(dict(name=name, folder=True))

    monkeypatch.setattr(school, "cloud_request", create)
    args = dict(site="pan", op="courseDirectory", folder="资料", expectedSpace="A",
                confirm=True, expectedProfile=tmp_path.name, course="3", id="f1")
    for _ in range(2):
        assert school.handle(s, args)["folder"] == "资料/春季/课_程"
    assert sum(map(len, dirs.values())) == 2
    for changed in (dict(confirm=False), dict(expectedSpace="B"), dict(folder="../别处")):
        with pytest.raises(ValueError):
            school.handle(s, {**args, **changed})


def test_archive_gap_does_not_duplicate(monkeypatch, tmp_path):
    from types import SimpleNamespace
    from contextlib import nullcontext
    import campus_files
    import school
    source = tmp_path / "slides"
    source.write_bytes(b"new")
    s = SimpleNamespace(get=lambda *_: {"name": "课件.pdf"}, cached_path=lambda _: source)
    monkeypatch.setattr(school, "listing", lambda *_: [{"name": "课件 (2).pdf", "folder": False, "id": "2", "size": 3}])
    monkeypatch.setattr(campus_files, "source", lambda path: path)
    monkeypatch.setattr(campus_files, "remote", lambda url: nullcontext(
        SimpleNamespace(iter_content=lambda _: [b"new"])))
    monkeypatch.setattr(school, "upload_stream", lambda *_: pytest.fail("重复上传"))
    assert school.archive_copy(s, "", "f1")["skipped"]

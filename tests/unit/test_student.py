import time, zipfile
from io import BytesIO
import pytest
from service import Service
import reader, student


@pytest.fixture
def demo(tmp_path, monkeypatch):
    monkeypatch.setenv("MODE", "demo")
    monkeypatch.setenv("API_KEY", "")
    monkeypatch.setenv("RAG", "basic")
    s = Service(tmp_path / "demo")
    s.sync()
    return s


def test_mirror_preserves_edits_and_skips_repeats(tmp_path, demo):
    s = demo
    student.storage(s, dict(local=str(tmp_path), cloud=str(tmp_path)))
    f = s.items["f4"]
    f["folder"] = "../讲义"
    dest = tmp_path / f["course"] / "_" / "讲义" / f["name"]
    dest.parent.mkdir(parents=True)
    dest.write_text("personal")

    def send():
        student.queue(s, dict(ids=["f4"]))
        for _ in range(300):
            row = student.queue(s, {})[0]
            if not row.get("busy"):
                return row
            time.sleep(0.01)
        raise AssertionError("queue stalled")

    assert send()["status"] == "已下载"
    assert send()["status"] == "已跳过"
    assert dest.read_text() == "personal" and len(list(dest.parent.iterdir())) == 2
    with pytest.raises(PermissionError):
        student.queue(s, dict(ids=["../.env"]))


def test_tutor_sources(demo):
    r = student.tutor(demo, dict(ids=["a0", "f4"], q="要求"))
    assert {v["id"] for v in r["refs"]} == {"a0", "f4"}
    with pytest.raises(ValueError):
        student.tutor(demo, dict(ids=["other"], q="要求"))


def test_safe_readers():
    from openpyxl import Workbook
    from docx import Document
    from pptx import Presentation

    def render(doc, ext):
        out = BytesIO()
        doc.save(out)
        return reader.preview("a." + ext, out.getvalue())["parts"][0][1]

    doc = Document()
    doc.add_paragraph().add_run("重点").bold = True
    assert "<b>重点</b>" in render(doc, "docx")
    book = Workbook()
    book.active["A1"] = "测试"
    assert "<td>测试</td>" in render(book, "xlsx")
    slides = Presentation()
    slides.slides.add_slide(slides.slide_layouts[0]).shapes.title.text = "第一页"
    assert "第一页" in render(slides, "pptx")
    buf = BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("../a.md", "**重点** <script>alert(1)</script>")
    result = reader.preview("a.zip", buf.getvalue(), "../a.md")["parts"][0][1]
    assert "<strong>" in result and "<script>" not in result
    assert (
        "hello"
        in reader.preview(
            "a.ipynb", b'{"cells":[{"source":["hello"],"cell_type":"code"}]}'
        )["parts"][0][1]
    )
    assert "<td>" in reader.preview("a.csv", b"a,b")["parts"][0][1]


@pytest.mark.parametrize("op", ["pause", "cancel"])
def test_stop_active_transfer(tmp_path, demo, monkeypatch, op):
    from threading import Event
    from pathlib import Path

    student.storage(demo, dict(local=str(tmp_path)))
    started, release = Event(), Event()

    def download(i, progress):
        progress(10)
        started.set()
        assert release.wait(5)
        progress(20)
        (demo.root / demo.items[i]["rev"]).write_bytes(b"x" * 20)
        return demo.root / demo.items[i]["rev"]

    monkeypatch.setattr(demo, "cached_path", download)
    job = student.queue(demo, dict(ids=["f4"]))[0]
    assert started.wait(5)
    student.queue(demo, dict(op=op, key=job["key"]))
    release.set()

    def wait():
        for _ in range(300):
            row = student.queue(demo, {})[0]
            if not row.get("busy"):
                return row
            time.sleep(0.01)
        pytest.fail("worker stalled")

    assert wait()["status"] == ("暂停" if op == "pause" else "已取消")
    assert not Path(job["path"]).exists()
    if op == "pause":
        student.queue(demo, dict(op="resume", key=job["key"]))
        assert wait()["status"] == "已下载"
        assert Path(job["path"]).read_bytes() == b"x" * 20


def test_tutor_uses_shared_model(demo, monkeypatch):
    calls = []
    monkeypatch.setattr(student, "ai", lambda: True)
    monkeypatch.setattr(student, "model", lambda *a: calls.append(a) or {"answer": "结果 [1]"})
    result = student.tutor(demo, dict(q="截止时间？", ids=["n0"], provider="codex"))
    assert result["answer"] == "结果 [1]"
    assert result["refs"][0]["id"] == "n0"
    assert calls[0][1][0] == "截止时间？"


def test_codex_conflicts_and_secrets(monkeypatch):
    import codex_bridge as c
    from types import SimpleNamespace

    monkeypatch.setenv("CANVAS_TOKEN", "not-a-token")
    monkeypatch.setenv("API_KEY", "not-a-key")
    assert not {"CANVAS_TOKEN", "API_KEY"} & c.environment().keys()

    def command(*args):
        assert args == ("mcp", "list", "--json")
        return SimpleNamespace(
            returncode=0, stdout='[{"name":"zhike","transport":{"command":"other"}}]'
        )

    monkeypatch.setattr(c, "command", command)
    for op in ("add", "remove"):
        with pytest.raises(ValueError, match="确认"):
            c.manage(dict(op=op))
        with pytest.raises(ValueError, match="未覆盖"):
            c.manage(dict(op=op, confirm=True))


def test_codex_early_stop(monkeypatch):
    import codex_bridge as c
    from types import SimpleNamespace

    monkeypatch.setattr(c, "cli", lambda: ["fake"])
    monkeypatch.setattr(c, "command", lambda *a: SimpleNamespace(returncode=0))
    c.cancel("before-launch")
    with pytest.raises(ValueError, match="已停止"):
        c.answer("问题", [], "before-launch")


def test_restore_interrupted_transfer(tmp_path, demo):
    student.storage(demo, dict(local=str(tmp_path)))
    job = dict(key="test", id="f4", rev=demo.items["f4"]["rev"], name="demo.txt",
               cloud=False, path=str(tmp_path / "demo.txt"), status="传输中", busy=True)
    student.persist_queue(demo, [job])
    student.queues.pop(str(demo.root), None)
    for _ in range(300):
        row = student.queue(demo, {})[0]
        if not row.get("busy"):
            break
        time.sleep(.01)
    assert row["status"] == "已下载"
    assert (tmp_path / "demo.txt").read_bytes() == demo.file("f4")
    assert student.queue(demo, {"op": "clear"}) == []
    assert not student.restore_queue(demo)


def test_notebook_appends_and_reads_external_edit(demo, tmp_path):
    vault = tmp_path / "Vault"
    vault.mkdir()
    student.storage(demo, {"local": "", "vault": str(vault)})
    args = dict(id="f0", page=2, op="append", confirm=True, text="第一次")
    student.notebook(demo, args)
    path = next(vault.rglob("*.md"))
    with path.open("a", encoding="utf8") as f:
        f.write("外部编辑")
    result = student.notebook(demo, dict(args, text="第二次"))
    assert result["text"].index("第一次") < result["text"].index("外部编辑") < result["text"].index("第二次")
    assert "第 2 页" in result["text"]
    with pytest.raises(ValueError):
        student.notebook(demo, dict(args, confirm=False))


def test_migration_never_overwrites_notebook(demo):
    profile = demo.root.name
    student.notebook(demo, dict(id="f0", op="append", text="本机", confirm=True))
    args = dict(profile=profile, op="import", notes={"f0": "另一台电脑"}, copies=True, confirm=True)
    assert student.migrate_notes(demo, args)["imported"] == 1
    assert student.migrate_notes(demo, args)["skipped"] == 1
    assert "本机" in student.migrate_notes(demo, dict(profile=profile, op="export"))["notes"]["f0"]
    with pytest.raises(ValueError):
        student.migrate_notes(demo, dict(args, profile="other"))


def test_study_aid_validates_provenance(demo, monkeypatch):
    monkeypatch.setattr(student, "ai", lambda: True)
    monkeypatch.setattr(student, "model", lambda *a, **kw: dict(
        chapters=[dict(index=1, title="复习"), dict(index=800, title="错误时间")],
        cards=[dict(source=0, q="问", a="答"), dict(source=-1, q="错误", a="未知")]))
    result = student.study_aid(demo, dict(op="chapters", cues=[[0, "开场"], [35, "复习"]]))
    assert result["rows"] == [[35, "复习", ""]]
    result = student.study_aid(demo, dict(op="cards", lessons=[dict(id="1", name="课堂", rows=[[8, "复习"]])]))
    assert len(result["cards"]) == 1 and result["cards"][0]["source"]["loc"] == 8


def test_open_notebook_uses_course_folder(demo, monkeypatch):
    opened = []
    monkeypatch.setattr(student, "open_folder", opened.append)
    student.notebook(demo, {"id": "f0", "op": "open", "path": "/ignored"})
    note = student.note_path(demo, demo.get("f0", "f"))
    assert opened == [note.parent]
    assert note.parent.is_dir() and not note.exists()


def test_semester_paths_and_account_guard(demo):
    demo.s.update(terms={"11": "秋季"}, courseNames={"11": "A/B", "12": "A_B"})
    assert student.course_path(demo, {"cid": 11, "course": "A/B"}) == ["秋季", "A_B (11)"]
    with pytest.raises(ValueError, match="账号"):
        student.queue(demo, {"ids": ["f1"], "semester": True, "profile": "other"})


def test_previous_file_text(demo):
    from service import uid
    f = demo.items["f4"]
    demo.remember_file(f)
    old = f["rev"]
    f["rev"] = uid()
    (demo.root / f["rev"]).write_text("增加实验步骤", encoding="utf-8")
    assert "+增加实验步骤" in demo.compare_file({"id": "f4", "rev": old})["diff"]
    assert "diff" not in demo.compare_file({"id": "f4", "rev": "../other"})


def test_offline_export_scoped_index(demo, tmp_path):
    from pathlib import Path
    import local_data
    demo.s["storage"] = {"local": str(tmp_path / "export")}
    x = demo.items["f0"]
    x["name"] = "<script>#?.pdf"
    x.update(cid=44, course="测试")
    demo.s["terms"] = {"44": "春季"}
    demo.items["n-test"] = dict(kind="n", cid=44, name="公告", body="<script>oops</script>", course="测试")
    d = dict(profile=demo.root.name, ids=["f0", "f0"], confirm=True)
    with pytest.raises(ValueError):
        local_data.offline_export(demo, dict(d, profile="other"))
    result = local_data.offline_export(demo, d)
    index = Path(result["path"])
    text = index.read_text(encoding="utf8")
    assert result["count"] == 1 and "春季 / 测试" in text
    assert "<script>" not in text and "%23" in text and "oops" in text
    assert next(index.parent.rglob("*.pdf")).read_bytes() == demo.file("f0")
    with pytest.raises(ValueError):
        local_data.progress_cloud(demo, dict(d, space="x", profile="other"))


def test_lecture_alignment(demo, monkeypatch):
    monkeypatch.setattr(demo, "index", lambda ids: None)
    x = demo.items["f0"]
    x.update(name="slides.pdf", parts=[("第 3 页", "simple linear regression estimation")])
    rows = student.align(demo, dict(ids=["f0"], cues=[[67, "simple linear regression estimation"]]))["rows"]
    assert rows[0]["time"] == 60 and rows[0]["page"] == 3 and rows[0]["rev"] == x["rev"]

def test_queue_does_not_hide_old_active_transfer(demo):
    jobs = [dict(status="已下载", key=str(i)) for i in range(500)]
    jobs.append(dict(status="传输中", key="oldest", busy=True))
    student.queues[str(demo.root)] = jobs
    assert student.queue(demo, {})[-1]["key"] == "oldest"


def test_archive_worker_recovery_and_account_scope(demo, monkeypatch):
    import archive_jobs as jobs
    import school

    x = demo.items["f4"]
    course = str(x.get("cid") or x["course"])
    r = dict(course=course, policy=jobs.key(["pan.A", course]), space="pan.A", folder="slides",
             mode="自动", allTypes=True, layout="tree",
             ignore=[f'{v["id"]}:{v["rev"]}' for v in demo.items.values() if v["kind"]=="f" and v is not x])
    payload = dict(profile=demo.root.name, rule=r, confirm=True)
    with pytest.raises(ValueError):
        jobs.handle(demo, dict(payload, op="configure", profile="other"))
    jobs.handle(demo, dict(payload, op="configure"))
    monkeypatch.setattr(school, "sessions", {"pan":{"spaceId":"B"}})
    calls = []
    monkeypatch.setattr(school,"handle",lambda s,d: calls.append(d))
    jobs.advance(demo, lambda: True)
    assert not calls
    task, = jobs.load(demo)["jobs"].values()
    assert task["status"] == "等待登录"
    monkeypatch.setitem(school.sessions, "pan", {"spaceId":"A"})
    reopened = Service(demo.root)
    jobs.advance(reopened, lambda: True)
    for _ in range(200):
        if reopened.root not in jobs.active:
            break
        time.sleep(.01)
    assert jobs.load(reopened)["jobs"][task["key"]]["status"] == "已归档"
    jobs.handle(reopened,dict(payload,op="clear"))
    jobs.advance(reopened, lambda: True)
    assert len(calls)==1 and calls[0]["expectedRev"]==x["rev"]
    assert not jobs.load(reopened)["jobs"]


def test_offline_course_budget_and_repeated_sync(demo, monkeypatch):
    import local_data
    x = demo.items["f0"]
    x["size"] = 2 * 1048576
    x["rev"] = "a" * 24  # new revision, not the pre-cached demo PDF
    cid = str(x.get("cid") or x["course"])
    sent = []
    monkeypatch.setattr(student, "queue", lambda s, d: sent.extend(d["ids"]))
    opts = dict(op="set", courses=[cid], profile=demo.root.name, confirm=True, limit=1)
    with pytest.raises(ValueError):
        local_data.offline_courses(demo, dict(opts, profile="other"))
    local_data.offline_courses(demo, opts)
    assert x["id"] not in sent
    local_data.offline_courses(demo, dict(opts, limit=50))
    assert x["id"] in sent
    sent.clear()
    (demo.root / x["rev"]).write_bytes(b"cached")
    local_data.offline_courses(demo, dict(opts, op="sync"))
    assert x["id"] not in sent
    local_data.offline_courses(demo, dict(opts, limit=0))
    assert (demo.root / x["rev"]).is_file()


def test_skill_history_and_preview(demo):
    import workflows
    opts = dict(name="验收", plan="作业", enabled=False)
    workflows.manage(demo, opts)
    edit = dict(opts, plan="资料\n下载")
    workflows.manage(demo, edit)
    workflows.manage(demo, edit)
    skill = demo.s["skills"]["验收"]
    assert [v["plan"] for v in skill["history"]] == ["作业"]
    assert workflows.enqueue(demo, dict(edit, test=True))["lines"] == ["资料"]


def test_no_fallback_after_first_token(monkeypatch):
    import connections, guidance, requests
    seen = []
    monkeypatch.setattr(guidance, "ai", lambda: True)
    monkeypatch.setattr(connections, "routed_config", lambda key: {"MODEL": key})

    def stream(messages, config):
        seen.append(config["MODEL"])
        yield "第一段"
        raise requests.Timeout()

    monkeypatch.setattr(guidance, "stream_messages", stream)
    it = guidance.stream_answer("问题", [dict(location="p1", text="资料")])
    assert next(it) == "第一段"
    with pytest.raises(requests.Timeout):
        next(it)
    assert seen == ["answer"]

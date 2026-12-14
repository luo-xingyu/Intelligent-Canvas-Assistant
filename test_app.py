from io import BytesIO
import zipfile, requests, pytest
from docx import Document
from pptx import Presentation
import pymupdf as pdf
import app
from service import Service
from documents import render, parse
from intelligence import check, search
from skills import route


@pytest.fixture
def s(tmp_path, monkeypatch):
    monkeypatch.setenv("API_KEY", "")
    monkeypatch.setenv("MODE", "demo")
    obj = Service(tmp_path)
    obj.sync()
    monkeypatch.setattr(app, "s", obj)
    return obj


def test_course_days_and_context(s):
    assert len({x["course"] for x in s.items.values()}) == 3
    r = route(s, "未来三天未提交的作业", [])
    assert r["ids"] == ["a0", "a1"]
    assert route(s, "检查其中第二项", r["ids"])["ids"] == ["a1"]
    assert route(s, "检查第五项", r["ids"])["op"] == "ask"
    assert route(s, "把这条会议公告加入待办", route(s, "查看最新公告", [])["ids"])[
        "ids"
    ] == ["n0"]


@pytest.mark.parametrize(
    "name,body,missing",
    [
        ("错.pdf", "研究背景 实验结果 方法比较", "命名"),
        ("学号_姓名.pdf", "研究背景 实验结果", "方法比较"),
        ("学号_姓名.pdf", "研究背景 实验结果 方法比较", ""),
    ],
)
def test_drafts(s, name, body, missing):
    a = s.items["a0"]
    assert any("提交说明" in x[2] for x in a["rules"])
    result = check(a, name, render(body))
    failed = [k for k, state, _ in result["results"] if state != "通过"]
    assert (len(failed) == 1 and missing in failed[0]) if missing else not failed


def test_pages_and_corruption(s):
    d = pdf.open()
    for i in range(7):
        d.new_page().insert_text((50, 50), "References" if i == 6 else "content")
    assert check(s.items["a0"], "a.pdf", d.tobytes())["results"][3][1] == "通过"
    d[6].insert_text((50, 30), "body")
    assert check(s.items["a0"], "a.pdf", d.tobytes())["results"][3][1] == "未通过"
    r = check(s.items["a0"], "a.pdf", b"broken")
    assert r["error"] and r["results"][-1][1] == "无法确定"


def test_ocr():
    img = pdf.open(stream=render("Machine Learning 2026"), filetype="pdf")[
        0
    ].get_pixmap(matrix=pdf.Matrix(2, 2))
    d = pdf.open()
    p = d.new_page()
    p.insert_image(p.rect, pixmap=img)
    assert "2026" in parse("scan.pdf", d.tobytes())[0][1]


def test_documents():
    buf = BytesIO()
    d = Document()
    d.add_heading("实验", 1)
    d.add_paragraph("正文")
    d.save(buf)
    assert parse("a.docx", buf.getvalue())[-1] == ["实验 · 第2段", "正文"]
    buf = BytesIO()
    d = Presentation()
    d.slides.add_slide(d.slide_layouts[0]).shapes.title.text = "梯度"
    d.save(buf)
    assert parse("a.pptx", buf.getvalue()) == [["第1张", "梯度"]]


def test_todo_change_grade_dedup(s):
    def save():
        p = s.prepare(
            "todo", ["n0"], {k: s.items["n0"][k] for k in ["time", "place", "action"]}
        )
        r = s.confirm(**p)
        assert s.confirm(**p) == r
        return r

    t = save()
    s.sync()
    assert len(s.s["news"]) == 2
    s.sync(True)
    s.sync()
    assert len(s.s["news"]) == 4
    assert t["place"] == "东中院 203" and s.items["g0"]["body"].startswith("95")
    u = save()
    assert t["id"] == u["id"] and u["place"] == "线上会议室"
    s.confirm(**s.prepare("delete", ["n0"], {}))
    assert not s.s["todos"]


def test_search_merge_summary_partial(s):
    files = [x for x in s.items.values() if x["kind"] == "f"]
    assert search(files, "最速下降")[0][:2] == ["f0", "第1页"]
    for mode in ["merge", "download", "summary"]:
        r = s.confirm(**s.prepare(mode, ["f2", "f1"], dict(folder="合集")))
        with zipfile.ZipFile(s.root / (r["zip"] + ".zip")) as z:
            assert len([n for n in z.namelist() if "课堂讲义" in n]) == 2
            if mode == "merge":
                d = pdf.open(stream=z.read("合集/合集.pdf"), filetype="pdf")
                assert "权重" in d[0].get_text() and "过拟合" in d[1].get_text()
                assert [r[2] for r in d.get_toc()] == [1, 2]
            if mode == "summary":
                assert "第1页" in z.read("合集/摘要.md").decode()
    (s.root / s.items["f1"]["rev"]).unlink()
    r = s.confirm(**s.prepare("download", ["f1", "f2"], dict(folder="合集")))
    assert len(r["成功"]) == len(r["失败"]) == 1


def post(action, **kw):
    return app.app.test_client().post(
        "/api/" + action, json=kw, headers={"X-Canvas": "local"}
    )


def draft():
    r = app.app.test_client().post(
        "/api/check",
        data={
            "id": "a0",
            "file": (BytesIO(render("研究背景 方法比较 实验结果")), "学号_姓名.pdf"),
        },
        headers={"X-Canvas": "local"},
    )
    return post("prepare", op="submit", ids=["a0"], params=r.json["draft"]).json


def test_authority(s):
    assert app.app.test_client().post("/api/sync").status_code == 403
    assert post("search", ids=["f99"], q="x").status_code == 403
    with pytest.raises(ValueError):
        s.prepare("todo", ["n0"], {})
    p = draft()
    post("cancel", token=p["token"])
    assert post("confirm", **p).status_code == 403
    p = draft()
    p["preview"]["params"]["name"] = "changed"
    assert post("confirm", **p).status_code == 400
    p = draft()
    new = draft()
    assert post("confirm", **p).status_code == 400
    assert not s.items["a0"]["submitted"]
    r = post("confirm", **new)
    assert r.json["submitted_at"] and post("confirm", **new).json == r.json


def test_interruption(s, monkeypatch):
    class Fake:
        queries = 0
        writes = 0

        def submission(self, a):
            self.queries += 1
            return {"submitted_at": None}

        def submit(self, *args):
            self.writes += 1
            raise requests.Timeout()

    s.client = Fake()
    s.items["a0"]["types"] = ["online_upload"]
    monkeypatch.setenv("ALLOW_SUBMIT", "true")
    p = draft()
    assert post("confirm", **p).status_code == 502
    assert post("confirm", **p).status_code == 400
    assert s.client.queries == 2 and s.client.writes == 1


def test_canvas_http_contract(s, monkeypatch):
    from canvas import Canvas

    monkeypatch.setenv("CANVAS_URL", "https://school.test")
    monkeypatch.setenv("CANVAS_TOKEN", "fixture")
    calls = []

    class Response:
        is_redirect = False
        links = {}

        def __init__(self, data):
            self.data = data

        def json(self):
            return self.data

        def raise_for_status(self):
            pass

    def http(method, url, **kwargs):
        calls.append((method, url))
        assert kwargs["headers"]["Authorization"] == "Bearer fixture"
        if url.endswith(("/modules", "/students/submissions")):
            return Response([])
        if url.endswith("courses"):
            return Response([dict(id=1, name="课")])
        if url.endswith("/assignments"):
            return Response(
                [
                    dict(
                        id=2,
                        name="任务",
                        description="<p>格式：pdf</p>",
                        submission={"grade": "A"},
                        submission_types=["online_upload"],
                    )
                ]
            )
        if url.endswith("discussion_topics"):
            return Response([dict(id=3, title="公告", message="<p>会议</p>")])
        if url.endswith("/self/files"):
            return Response(
                dict(upload_url="https://upload.test", upload_params={"key": "fixture"})
            )
        if url.endswith("/files"):
            return Response([])
        if url.endswith("/self"):
            return Response(dict(submitted_at=None))
        if url.endswith("/submissions"):
            assert kwargs["data"]["submission[file_ids][]"] == 44
            return Response(
                dict(
                    id=88,
                    submitted_at="2026-01-01T12:00:00Z",
                    workflow_state="submitted",
                )
            )
        raise AssertionError(url)

    def upload(url, **kwargs):
        assert url == "https://upload.test" and "headers" not in kwargs
        assert kwargs["files"]["file"][0] == "学号_姓名.pdf"
        return Response(dict(id=44))

    monkeypatch.setattr(requests, "request", http)
    monkeypatch.setattr(requests, "post", upload)
    monkeypatch.setenv("ALLOW_SUBMIT", "true")
    s.client = Canvas()
    s.sync()
    assert s.items["g1-2"]["body"] == "A" and s.items["n1-3"]["body"] == "会议"
    f = app.app.test_client().post(
        "/api/check",
        data={"id": "a1-2", "file": (BytesIO(render("研究背景")), "学号_姓名.pdf")},
        headers={"X-Canvas": "local"},
    )
    p = s.prepare("submit", ["a1-2"], f.json["draft"])
    assert s.confirm(**p)["id"] == 88 and s.confirm(**p)["id"] == 88
    assert (
        sum(method == "POST" and u.endswith("/submissions") for method, u in calls) == 1
    )


@pytest.mark.parametrize(
    "model_name", ["qwen", "qwen3.8-27b", "deepseek-chat", "deepseek-reasoner"]
)
def test_model_contract(s, monkeypatch, model_name):
    import json

    monkeypatch.setenv("MODEL", model_name)
    monkeypatch.setenv("API_KEY", "dummy")
    monkeypatch.setenv("API_BASE_URL", "https://models.sjtu.edu.cn/api/v1")

    def fake(url, **kwargs):
        assert url == "https://models.sjtu.edu.cn/api/v1/chat/completions"
        assert kwargs["json"]["model"] == model_name
        prompt = kwargs["json"]["messages"][0]["content"]
        if "意图" in prompt:
            obj = dict(op="assignments", days=3)
        elif "语义检索" in prompt:
            obj = dict(hits=[[0, 9, "相关"]])
        elif "判断" in prompt:
            obj = {"pass": True, "quote": "原文中没有这句话"}
        elif "公告事件" in prompt:
            obj = dict(time="周五", place="教室", action="展示")
        else:
            obj = dict(
                deadline="2030-01-01T00:00:00Z", rules=[["内容", "比较方法", "说明"]]
            )

        class R:
            def raise_for_status(self):
                pass

            def json(self):
                return {"choices": [{"message": {"content": json.dumps(obj)}}]}

        return R()

    monkeypatch.setattr(requests, "post", fake)
    import service

    demo = service.demo

    def natural(*args):
        for x in demo(*args):
            if x["id"] == "a0":
                x["body"] = "请比较两种方法，截止时间以说明为准。"
            yield x

    monkeypatch.setattr(service, "demo", natural)
    s.sync()
    assert s.items["a0"]["deadline"] != s.items["a0"]["due"]
    assert s.items["n0"]["place"] == "教室"
    assert (
        check(s.items["a0"], "a.pdf", render("实验结果"))["results"][-1][1]
        == "无法确定"
    )
    assert route(s, "未来三天未提交", [])["ids"] == ["a0", "a1"]
    assert search([s.items["f2"]], "近义概念")[0][4] == "相关"


def test_edit_and_index(s):
    params = {"rules": [["内容", "新要求", "人工修订"]]}
    p = s.prepare("rules", ["a0"], params)
    s.confirm(**p)
    s.sync()
    assert s.items["a0"]["rules"] == params["rules"]
    old = s.items["f0"]["rev"]
    s.items["f0"]["signature"]["text"] = "旧版本"
    s.sync()
    assert s.items["f0"]["rev"] != old and s.items["f0"]["parts"][0][0] == "第1页"


def test_mcp_review(s, monkeypatch):
    import connector, asyncio

    monkeypatch.setattr(connector, "call", lambda op, params: post(op, **params).json)
    assert {"query", "prepare", "read_material"} == {
        t.name for t in asyncio.run(connector.mcp.list_tools())
    }
    assert connector.read_material("f0", "第1页")["parts"][0][0] == "第1页"
    assert connector.query("查看最新公告", [])["sources"][0]["id"] == "n0"
    r = connector.prepare(
        "todo", ["n0"], dict(time="周一", place="线上", action="会议")
    )
    assert r["review"].endswith(r["token"]) and not s.s["todos"]
    preview = post("preview", token=r["token"]).json
    assert post("confirm", **preview).json["place"] == "线上"


def test_attachment_and_posted_fallback(monkeypatch):
    from canvas import Canvas

    monkeypatch.setenv("CANVAS_URL", "https://school.test")
    monkeypatch.setenv("CANVAS_TOKEN", "fixture")
    c = Canvas()

    def all_rows(path, **params):
        return {
            "assignments": [
                dict(
                    id=10,
                    name="报告",
                    description='<a href="/files/7/download" data-url="/files/7">附件</a>',
                )
            ],
            "discussion_topics": [
                dict(
                    id=9,
                    title="公告",
                    message="会议",
                    posted_at=None,
                    created_at="2026-10-12T10:00:00Z",
                )
            ],
            "files": [],
            "modules": [],
            "submissions": [],
        }[path.split("/")[-1]]

    class File:
        def json(self):
            return dict(
                id=7, display_name="附件.pdf", url="https://school.test/files/7"
            )

    monkeypatch.setattr(c, "all", all_rows)
    monkeypatch.setattr(c, "call", lambda path: File())
    a, n, f = list(c.course_resources(dict(id=1, name="课程")))
    assert a["attachments"] == [f["id"]] and n["posted"] == "2026-10-12T10:00:00Z"


def test_live_lazy_index_and_guard(s, monkeypatch):
    from copy import deepcopy

    rows = [deepcopy(x["signature"]) for x in s.items.values()]
    for x in rows:
        if x["kind"] == "f":
            x["version"] = "new"

    class Client:
        reads = 0

        def resources(self):
            return deepcopy(rows)

        def download(self, f):
            self.reads += 1
            return render("课程内容")

    s.client = Client()
    monkeypatch.setenv("ALLOW_SUBMIT", "false")
    monkeypatch.setenv("API_KEY", "dummy")
    s.sync()
    assert s.client.reads == 0
    s.items["f1"].pop("parts", None)
    s.index(["f1"])
    assert s.client.reads == 1
    s.index(["f1"])
    assert s.client.reads == 1
    s.s["draft"] = dict(id="a0", version="x", rev=s.items["a0"]["rev"])
    p = s.prepare("submit", ["a0"], dict(version="x"))
    assert not s.public()["canSubmit"]
    with pytest.raises(PermissionError):
        s.confirm(**p)
    assert not s.items["a0"]["submitted"]


def test_429_recovery(monkeypatch):
    import intelligence

    monkeypatch.setenv("API_KEY", "dummy")
    monkeypatch.setenv("MODEL", "qwen")
    monkeypatch.setenv("API_BASE_URL", "https://example.test")
    sleeps = []

    class Reply:
        headers = {"Retry-After": "3"}

        def __init__(self, n):
            self.status_code = n

        def raise_for_status(self):
            assert self.status_code == 200

        def json(self):
            return {"choices": [{"message": {"content": '{"days":3}'}}]}

    sequence = iter([Reply(429), Reply(200)])
    monkeypatch.setattr(requests, "post", lambda *a, **kw: next(sequence))
    monkeypatch.setattr(intelligence.time, "sleep", sleeps.append)
    assert intelligence.model("天数", "三天") == {"days": 3} and sleeps == [3]


def test_missing_model_intent_clarifies(s, monkeypatch):
    import skills

    monkeypatch.setattr(skills, "ai", lambda: True)
    monkeypatch.setattr(skills, "model", lambda *args: {})
    assert route(s, "请处理一下", [])["op"] == "ask"


def test_structure_and_filename(s, monkeypatch):
    monkeypatch.setenv("API_KEY", "dummy")
    result = check(
        s.items["a0"], "123456_张三.pdf", render("研究背景\n方法比较\n实验结果")
    )
    assert all(r[1] == "通过" for r in result["results"])
    assert (
        check(s.items["a0"], "错误.pdf", render("只有研究背景"))["results"][2][1]
        == "未通过"
    )


def test_chat_does_not_download_library_or_block_simple_queries(s, monkeypatch):
    import skills
    from concurrent.futures import ThreadPoolExecutor
    from threading import Event

    s.items["f1"].pop("parts")
    s.save()
    monkeypatch.setattr(
        Service, "index", lambda *args: pytest.fail("unexpected indexing")
    )
    result = post("chat", staged=True, q="哪些课件讲过梯度下降", context=[]).json
    assert result["remaining"] == ["f1"] and "f0" in result["ids"]
    assert post("rank", staged=True, ids=["f0"], q="梯度下降").json[0][0] == "f0"
    assert post("rank", staged=True, ids=["a1"], q="x").status_code == 403
    waiting, release = Event(), Event()

    def slow(*args):
        waiting.set()
        release.wait(5)
        return {"op": "news"}

    monkeypatch.setattr(skills, "model", slow)
    monkeypatch.setattr(skills, "ai", lambda: True)
    with ThreadPoolExecutor(2) as pool:
        a = pool.submit(post, "chat", staged=True, q="有什么动态", context=[])
        try:
            assert waiting.wait(2)
            with app.lock:
                assert pool.submit(
                    post, "chat", staged=True, q="查看最新公告", context=[]
                ).result(2).json["ids"] == ["n0"]
        finally:
            release.set()
        assert a.result().status_code == 200


def test_followup_plans(s, monkeypatch):
    r = route(
        s,
        "帮我看看最近有哪些作业还没有完成，按照紧急程度排序，并告诉我每个作业需要提交什么",
        [],
        staged=True,
    )
    assert r["steps"] == ["requirements"] and r["ids"] == ["a0", "a1", "a2"]
    assert route(s, "第二个作业什么时候交", r["ids"])["ids"] == ["a1"]
    assert route(s, "帮我检查第二个作业", r["ids"])["ids"] == ["a1"]
    assert route(s, "把最新公告加入待办", [])["ids"] == ["n0"]
    assert route(s, "再对比它们", ["f1", "f2"])["op"] == "answer"
    import skills

    monkeypatch.setattr(skills, "ai", lambda: True)
    monkeypatch.setattr(
        skills,
        "model",
        lambda *args: dict(
            op="assignments", unsubmitted=True, steps=["requirements", "submit"]
        ),
    )
    r = route(s, "梳理我的任务", [])
    assert r["steps"] == ["requirements"] and len(r["ids"]) == 3


def test_stream_evidence_and_permission(s, monkeypatch):
    import json, guidance

    monkeypatch.setattr(
        guidance, "stream_answer", lambda question, refs: iter(["通过", "〔1〕"])
    )
    result = post("answer", staged=True, q="正则化", ids=["f2"])
    chunks = [json.loads(row) for row in result.data.splitlines()]
    assert chunks[0]["refs"][0]["location"] == "第1页"
    assert chunks[1:] == [{"text": "通过"}, {"text": "〔1〕"}, {"done": True}]
    assert post("answer", staged=True, q="x", ids=["a0"]).status_code == 403


def test_module_and_feedback(s, monkeypatch):
    from canvas import Canvas

    c = Canvas.__new__(Canvas)
    c.base = "https://school.test"
    rows = {
        "modules": [
            dict(
                name="Week 8", items=[dict(type="File", content_id=7, title="Lecture")]
            )
        ],
        "submissions": [
            dict(
                assignment_id=3,
                user_id=1,
                submission_comments=[
                    dict(author_id=1, comment="自己"),
                    dict(author_id=2, comment="反馈内容"),
                ],
            )
        ],
        "assignments": [dict(id=3, name="报告", submission=dict(grade="A"))],
        "discussion_topics": [],
        "files": [
            dict(id=7, display_name="slides.pdf", url="https://school.test/file")
        ],
    }
    monkeypatch.setattr(c, "all", lambda path, **params: rows[path.split("/")[-1]])
    a, g, f = list(c.course_resources(dict(id=1, name="课程")))
    assert g["feedback"] == "反馈内容" and "自己" not in g["body"]
    assert f["week"] == 8 and f["category"] == "课件"


def test_native_export_requires_confirmation(s):
    p = s.prepare("download", ["f0"], {"folder": "资料"})
    assert post("manifest", token=p["token"]).status_code == 403
    r = s.confirm(**p)
    names = post("manifest", token=r["zip"]).json
    assert len(names) == 2 and names[0].endswith(".pdf")
    client = app.app.test_client()
    assert client.get("/export/" + r["zip"] + "/0").data == s.file("f0")
    assert client.get("/export/" + r["zip"] + "/3").status_code == 404


def test_semantic_advice_and_no_invented_quote(s, monkeypatch):
    import intelligence

    monkeypatch.setattr(intelligence, "ai", lambda: True)
    monkeypatch.setattr(
        intelligence,
        "model",
        lambda *args: {
            "results": [
                {"pass": True, "quote": "引用 证据", "reason": "原文已覆盖"},
                {"pass": True, "quote": "不存在"},
            ]
        },
    )
    a = dict(
        s.items["a0"], rules=[["内容", "判断一", "说明"], ["内容", "判断二", "说明"]]
    )
    result = check(a, "a.txt", "引用证据".encode())
    assert result["results"][1][1] == "通过" and result["results"][2][1] == "无法确定"
    assert result["advice"]["1"] == "原文已覆盖"


def test_local_metadata_survives_sync(s):
    p = s.prepare("label", ["f0", "f1"], {"week": 7, "category": "实验资料"})
    assert s.items["f0"]["week"] != 7
    old = s.prepare("merge", ["f0", "f1"], {"folder": "合集"})
    s.confirm(**p)
    s.sync()
    assert s.items["f0"]["week"] == 7 and s.items["f1"]["category"] == "实验资料"
    with pytest.raises(ValueError):
        s.confirm(**old)


def test_filename_does_not_flood_results():
    f = dict(id="f0", name="优化讲义.pdf", parts=[["第1页", "甲"], ["第2页", "乙"]])
    assert len(search([f], "优化讲义", semantic=False)) == 1

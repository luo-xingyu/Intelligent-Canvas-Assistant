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
    monkeypatch.setenv("RAG", "basic")
    monkeypatch.setenv("RERANK", "off")
    monkeypatch.setenv("API_KEY", "")
    monkeypatch.setenv("MODE", "demo")
    for key in ("CANVAS_ACCOUNTS", "CANVAS_ACCOUNT_ID", "CANVAS_TOKEN_VAULT", "OFFLINE_PROFILE"):
        monkeypatch.setenv(key, "")
    obj = Service(tmp_path)
    obj.sync()
    monkeypatch.setattr(app, "s", obj)
    return obj


def test_assignment_summary_counts_only_overdue_unsubmitted(s):
    for row in s.items.values():
        if row["kind"] == "a":
            row.update(submitted=True, due="2020-01-01T00:00:00Z")
    s.items["a0"].update(submitted=False)
    s.items["a1"].update(submitted=False, due=None)
    result = route(s, "未提交的作业有哪些", [])
    assert result["ids"] == ["a1", "a0"]
    assert result["message"] == "找到 2 项未交作业，其中 1 项已逾期未交。"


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
        if url.endswith(("/files","/folders")):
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
    assert {
        "query",
        "prepare",
        "read_material",
        "draft_skill",
        "run_skill",
        "list_skills",
        "task_status",
    } == {t.name for t in asyncio.run(connector.mcp.list_tools())}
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
            "folders": [],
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


@pytest.mark.parametrize("question", ["你好", "你能做什么", "为什么天空是蓝色的？"])
def test_chat_reply_uses_active_model(s, monkeypatch, question):
    import skills

    def respond(prompt, data):
        assert "可用课程工具" in prompt and data[0] == question
        return {"op": "reply", "message": "模型生成的回答"}

    monkeypatch.setattr(skills, "ai", lambda: True)
    monkeypatch.setattr(skills, "model", respond)
    response = post("chat", q=question, context=[], staged=True)
    assert response.json == dict(op="reply", ids=[], message="模型生成的回答")


def test_time_query_uses_clock_without_model(s, monkeypatch):
    import skills
    from datetime import datetime

    monkeypatch.setattr(skills, "now", lambda: datetime.fromisoformat("2030-01-01T09:07:00+08:00"))
    monkeypatch.setattr(skills, "model", lambda *args: pytest.fail("time must use the clock"))
    assert route(s, "现在几点", [])["message"] == "现在是09:07（北京时间，UTC+8）。"


def test_model_can_pick_tool_or_ask_for_missing_information(s, monkeypatch):
    import skills

    monkeypatch.setattr(skills, "ai", lambda: True)
    monkeypatch.setattr(skills, "model", lambda *args: {"op": "ask", "message": "是指哪门课程？"})
    assert route(s, "帮我处理一下", [])["message"] == "是指哪门课程？"
    monkeypatch.setattr(skills, "model", lambda *args: {"op": "todo", "index": 1})
    assert route(s, "把这场会列为行动事项", ["n0"])["op"] == "todo"
    assert not s.s["todos"]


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
            "folders": [],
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


def test_calendar_events_filter(s):
    from filters import window
    from intelligence import now

    assert route(s, "明天截止的作业", [])["ids"] == ["a0"]
    assert route(s, "后天未交作业", [])["ids"] == ["a1"]
    assert route(s, "未来两天的会议公告", [])["ids"] == []
    assert route(s, "未来五天的会议公告", [])["ids"] == ["n0"]
    assert route(s, "最新考试公告", [])["ids"] == []
    assert route(s, "机器学习第二周讲义", [], staged=True)["ids"] == ["f1"]
    assert route(s, "人机交互技术讲义", [], staged=True)["ids"] == []
    assert window("十二月二十一日", now())[0].day == 21
    assert window("下周三", now())[0].weekday() == 2
    s.sync(True)
    assert next(n for n in s.s["news"] if n["id"] == "n0")["changes"]["地点"] == [
        "东中院 203",
        "线上会议室",
    ]


def test_rules_range(s):
    a = dict(
        due=None, rules=[["篇幅", "5至10字", "说明"], ["章节", "摘要、结论", "说明"]]
    )
    assert [x[1] for x in check(a, "a.txt", "摘要与结论".encode())["results"][1:]] == [
        "通过",
        "通过",
    ]
    assert all(
        x[1] == "未通过" for x in check(a, "a.txt", "摘要".encode())["results"][1:]
    )


def test_cached_file_verification(s):
    f = s.items["f4"]
    old = f["rev"]

    class Fake:
        def resources(self):
            return [dict(f["signature"])]

        def download(self, x):
            return b"replacement"

    s.client = Fake()
    s.sync(verify=True)
    assert s.items["f4"]["rev"] != old and s.file("f4") == b"replacement"
    assert s.index(["f4"])[0]["parts"][0][1] == "replacement"


def test_retry_partial_export(s):
    (s.root / s.items["f1"]["rev"]).unlink()
    response = s.confirm(**s.prepare("download", ["f0", "f1"], dict(folder="资料")))
    retry = post("retry", token=response["zip"]).json
    assert retry["preview"]["ids"] == ["f1"]
    assert post("cancel", token=retry["token"]).status_code == 200


def test_skill_controls(s):
    import workflows

    draft = post(
        "chat", q="创建技能「周报」：查未交作业，再查最新公告", context=[], staged=True
    ).json["draft"]
    assert draft["name"] == "周报" and not s.s.get("skills")
    assert post("skill", **draft, enabled=True, minutes=15).status_code == 200
    assert post("skill", name="攻击", plan="提交 作业", enabled=True).status_code == 400
    assert (
        post(
            "skill", name="写入", plan="公告 最新\n待办", enabled=True, minutes=15
        ).status_code
        == 400
    )
    s.s["skills"]["周报"]["next"] = "2000-01-01T00:00:00Z"
    workflows.schedule(s)
    job = next(iter(s.s["jobs"].values()))
    workflows.advance(s, job)
    restarted = Service(s.root)
    j = restarted.s["jobs"][job["id"]]
    workflows.advance(restarted, j)
    assert j["status"] == "完成" and len(j["log"]) == 2
    assert post("skill", **draft, enabled=False).status_code == 200
    assert post("run", name="周报").status_code == 400
    assert "周报" not in post("skill", name="周报", delete=True).json["skills"]


def test_job_recovery(s, monkeypatch):
    import workflows

    j = workflows.enqueue(s, dict(name="会议提醒"))
    workflows.advance(s, j)
    place = s.items["n0"].pop("place")
    workflows.advance(s, j)
    assert j["status"] == "失败" and len(j["log"]) == 1
    s.items["n0"]["place"] = place
    post("job", id=j["id"], op="retry")
    workflows.advance(s, j)
    assert j["status"] == "待确认" and not s.s["todos"]
    preview = post("preview", token=j["token"]).json
    assert post("confirm", **preview).status_code == 200
    assert j["status"] == "完成" and len(s.s["todos"]) == 1


def test_notify_snooze(s, monkeypatch):
    import desktop

    sent = []
    monkeypatch.setattr(desktop, "start_tray", lambda cb: None)
    monkeypatch.setattr(desktop, "notify", sent.append)
    desktop.tick(s, None)
    assert not sent
    desktop.configure(s, dict(enabled=True, login=False, minutes=5, hours=48), None)
    desktop.tick(s, None)
    s.s.pop("nextSync")
    desktop.tick(s, None)
    assert len(sent) == 1
    desktop.snooze(s)
    s.sync(True)
    s.s.pop("nextSync")
    desktop.tick(s, None)
    assert len(sent) == 1
    s.s.pop("snooze")
    s.s.pop("nextSync")
    desktop.tick(s, None)
    assert len(sent) == 2 and "2 条" in sent[-1]


def test_linux_login(tmp_path, monkeypatch):
    import desktop

    monkeypatch.setattr(desktop, "WIN", False)
    monkeypatch.setattr(desktop, "WSL", False)
    monkeypatch.setenv("XDG_CONFIG_HOME", str(tmp_path))
    desktop.login(True)
    entry = tmp_path / "autostart/zhike-canvas.desktop"
    assert "--background" in entry.read_text("utf8")
    desktop.login(False)
    assert not entry.exists()


def test_duplicate_confirmation_after_interruption(s, monkeypatch):
    class Fake:
        writes = 0

        def submission(self, a):
            return dict(submitted_at=None)

        def submit(self, *args):
            self.writes += 1
            raise requests.Timeout()

    s.client = Fake()
    monkeypatch.setenv("ALLOW_SUBMIT", "true")
    s.items["a0"]["types"] = ["online_upload"]
    first = draft()
    assert post("confirm", **first).status_code == 502
    second = draft()
    (s.root / second["preview"]["params"]["version"]).write_bytes(
        (s.root / first["preview"]["params"]["version"]).read_bytes()
    )
    assert post("confirm", **second).status_code == 400 and s.client.writes == 1


def test_embedded_image_ocr(monkeypatch):
    monkeypatch.setenv("OCR_IMAGES", "true")
    image = (
        pdf.open(stream=render("Image 2026"), filetype="pdf")[0]
        .get_pixmap(matrix=pdf.Matrix(2, 2))
        .tobytes()
    )
    d = Document()
    d.add_paragraph("正文")
    d.add_picture(BytesIO(image))
    buf = BytesIO()
    d.save(buf)
    assert any(
        "2026" in t and loc.startswith("插图")
        for loc, t in parse("embedded.docx", buf.getvalue())
    )


def test_student_description():
    from canvas import description

    html = description(
        '<p onclick="bad()"><b>必交</b><br>第二行</p><script>bad()</script><a href="javascript:bad()">危险</a><ol><li>清单</li></ol>',
        "https://canvas.test",
    )
    assert "<b>必交</b><br>第二行" in html and "<li>清单</li>" in html
    assert "bad" not in html and "javascript" not in html


def test_model_step_arguments(s, monkeypatch):
    import workflows

    monkeypatch.setattr(workflows, "ai", lambda: True)
    monkeypatch.setattr(
        workflows,
        "model",
        lambda *a: {
            "name": "查作业公告",
            "plan": "作业 未来三天 未交\n要求 上一步作业\n公告 最新",
        },
    )
    assert workflows.generate("帮我查")["plan"] == "作业 未来三天 未交\n要求\n公告 最新"


def test_pending_todo_reminder(s, monkeypatch):
    import desktop
    from intelligence import now
    from datetime import timedelta

    clock = now().replace(hour=14, minute=44, second=59)
    at = clock + timedelta(seconds=1)
    s.s.update(
        desktop=dict(enabled=True), nextSync=(clock + timedelta(minutes=15)).isoformat()
    )
    s.confirm(
        **s.prepare(
            "todo",
            ["n0"],
            dict(time=at.strftime("%Y-%m-%d %H:%M"), action="开会", place="教室"),
        )
    )
    sent = []
    monkeypatch.setattr(desktop, "start_tray", lambda cb: None)
    monkeypatch.setattr(desktop, "notify", sent.append)
    monkeypatch.setattr(desktop, "now", lambda: clock)
    desktop.remind_todos(s, None, app.lock)
    assert not sent
    clock = at
    desktop.remind_todos(s, None, app.lock)
    desktop.remind_todos(Service(s.root), None, app.lock)
    assert len(sent) == 1 and "14:45" in sent[0]


def test_planner_confirm(s, monkeypatch):
    from canvas import Canvas

    calls = []

    class Response:
        def json(self):
            return dict(id=567)

        def raise_for_status(self):
            return None

    s.client = Canvas.__new__(Canvas)
    s.items["n0"]["cid"] = 12

    def fake(path, method, **kw):
        calls.append((path, method, kw.get("json")))
        return Response()

    monkeypatch.setattr(s.client, "call", fake)
    params = dict(time="2027-01-01 14:45", place="线上", action="答辩", syncCanvas=True)
    p = s.prepare("todo", ["n0"], params)
    assert not calls
    s.confirm(**p)
    s.confirm(**p)
    assert (
        len(calls) == 1
        and calls[0][:2] == ("planner_notes", "POST")
        and calls[0][2]["todo_date"].endswith("+08:00")
    )
    s.confirm(**s.prepare("todo", ["n0"], dict(params, time="2027-01-02 14:45")))
    assert calls[-1][:2] == ("planner_notes/567", "PUT")
    s.confirm(**s.prepare("delete", ["n0"], {"syncCanvas": True}))
    assert calls[-1][:2] == ("planner_notes/567", "DELETE")


def test_preview_file_authority(s):
    assert post("filePreview", id="f4").json[0][1] == "章节：实验结果"
    assert post("filePreview", id="unknown").status_code == 403


def test_skill_category_scope(s):
    import workflows

    j = workflows.enqueue(s, dict(name="课件列表", test=True, plan="资料 课件"))
    workflows.advance(s, j)
    assert set(j["ids"]) == {"f0", "f3"}


def test_campus_transfer_and_video_range(s, monkeypatch):
    client = app.app.test_client()
    headers = {"X-Canvas": "local"}
    url = "/api/cloudFile"
    assert client.post(url, json={"key": "f4"}).status_code >= 400
    for key in ("../.env", "a" * 24, "a1"):
        assert client.post(url, headers=headers, json={"key": key}).status_code >= 400
    response = client.post(url, headers=headers, json={"key": "f4"})
    assert response.data == s.file("f4")
    assert response.headers["Cache-Control"] == "no-store"
    s.items["f4"]["name"] = "测试.webm"
    s.cached_path("f4").write_bytes(b"0123456789")
    video = client.get("/file/f4", headers={"Range": "bytes=3-6"})
    assert (video.status_code, video.mimetype, video.data) == (206, "video/webm", b"3456")


def test_recording_tabs_for_enrolled_courses():
    from canvas import Canvas

    client = Canvas.__new__(Canvas)
    client.base = "https://oc.sjtu.edu.cn"
    client.course_names = {"42": "计算机科学导论"}
    client.all = lambda path: [
        dict(id="context_external_tool_8329", label="课堂视频"),
        dict(id="context_external_tool_18717", label="旧版", hidden=True),
        dict(id="context_external_tool_12", label="其他"),
    ]
    assert client.video_tools("42") == [dict(label="课堂视频", tool="8329")]
    with pytest.raises(PermissionError):
        client.video_tools("43")


def test_model_probe_timeout_preserves_settings(monkeypatch):
    import connections

    def slow_model(url, **kwargs):
        assert kwargs["timeout"] == (6, 75)
        raise requests.ReadTimeout()

    monkeypatch.setattr(requests, "post", slow_model)
    with pytest.raises(ValueError, match="模型服务响应超时"):
        connections.probe(dict(API_BASE_URL="https://example.test/v1", MODEL="qwen", API_KEY="fixture"))


def test_local_connections(s, tmp_path, monkeypatch):
    import connections
    from dotenv import dotenv_values

    env = tmp_path / ".env"
    env.write_text("ALLOW_SUBMIT=false\n# keep\n")
    monkeypatch.setattr(connections, "ENV", env)
    for k, v in connections.DEFAULTS.items():
        monkeypatch.setenv(k, v)
    monkeypatch.setenv("CANVAS_TOKEN", "private-test-token")
    client = app.app.test_client()
    def post(**body):
        return client.post("/api/connections", headers={"X-Canvas":"local"}, json=body)

    assert b"private-test-token" not in post().data
    ai = dict(section="ai", MODEL="qwen", API_BASE_URL="https://example.test/v1")
    assert post(**ai, API_KEY="test-key").json["ok"]
    assert post().json["hasKey"] and b"test-key" not in post().data
    assert post(**dict(ai, API_BASE_URL="https://other.test"), test=True).status_code == 400
    assert post(**ai, clear=True).json["ok"]
    assert not post().json["hasKey"]
    assert dotenv_values(env)["ALLOW_SUBMIT"] == "false"
    assert "# keep" in env.read_text()
    canvas = dict(section="canvas", CANVAS_URL="https://oc.sjtu.edu.cn", MODE="live")
    before = env.read_text()
    monkeypatch.setattr(requests, "get", lambda *a, **kw: requests.Response())
    assert post(**canvas, CANVAS_TOKEN="wrong").status_code == 400
    assert env.read_text() == before and app.s is s
    r = requests.Response()
    r.status_code = 200
    r._content = b'{"id":7,"name":"Tester"}'
    monkeypatch.setattr(requests, "get", lambda *a, **kw: r)
    assert "Tester" in post(**canvas,test=True).json["message"]
    assert env.read_text() == before
    assert post(**canvas).json["ok"] and app.s is None
    assert dotenv_values(env)["MODE"] == "live"


def test_saved_canvas_accounts(s, tmp_path, monkeypatch):
    import connections
    from dotenv import dotenv_values

    env = tmp_path / ".env"
    monkeypatch.setattr(connections, "ENV", env)
    monkeypatch.setenv("MODE", "live")
    monkeypatch.setenv("CANVAS_TOKEN", "old-secret")
    monkeypatch.setenv("CANVAS_URL", "https://canvas.test")
    tokens = {"old-secret": (1, "甲"), "new-secret": (2, "乙")}

    def profile(url, headers, **kwargs):
        assert url == "https://canvas.test/api/v1/users/self/profile"
        response = requests.Response()
        row = tokens.get(headers["Authorization"].removeprefix("Bearer "))
        response.status_code = 200 if row else 401
        if row:
            response._content = ('{"id":%s,"name":"%s"}' % row).encode()
        return response

    monkeypatch.setattr(requests, "get", profile)
    client = app.app.test_client()

    def settings(**body):
        return client.post("/api/connections", headers={"X-Canvas": "local"}, json=body)

    assert settings().json["activeCanvasAccount"] == "legacy"
    assert settings(section="canvas", op="add", MODE="live", CANVAS_URL="https://canvas.test", CANVAS_TOKEN="new-secret").json["ok"]
    state = settings()
    assert len(state.json["canvasAccounts"]) == 2
    assert b"old-secret" not in state.data and b"new-secret" not in state.data
    added = state.json["activeCanvasAccount"]
    assert settings(section="canvas", op="switch", id="legacy").json["ok"]
    assert dotenv_values(env)["CANVAS_TOKEN"] == "old-secret"
    tokens.pop("new-secret")
    assert settings(section="canvas", op="switch", id=added).status_code == 400
    assert settings().json["activeCanvasAccount"] == "legacy"
    assert settings(section="canvas", op="delete", id=added).json["ok"]
    assert settings().json["activeCanvasAccount"] == "legacy"
    assert "new-secret" not in env.read_text()
    assert settings(section="canvas", op="demo").json["ok"]
    assert len(settings().json["canvasAccounts"]) == 1
    assert settings(section="canvas", op="switch", id="legacy").json["ok"]
    assert settings(section="canvas", op="delete", id="legacy").json["ok"]
    assert settings().json["MODE"] == "demo"
    assert not settings().json["canvasAccounts"] and "old-secret" not in env.read_text()


def test_only_explicit_module_weeks():
    from canvas import course_week

    assert course_week("第十二周 · 实验内容") == 12
    assert course_week("Week-08 · 文件") == 8
    assert course_week("实验 12 · 2026-12-10") == 0


def test_version_contract(s, monkeypatch):
    from pathlib import Path
    version = (Path(app.__file__).parent / "VERSION").read_text().strip()
    assert post("state").json["version"] == version

    def check(current, install):
        assert current == version
        return dict(newer=True, version="v99.0.0")

    import updater
    monkeypatch.setattr(updater, "check", check)
    assert post("release").json == dict(currentVersion=version, newer=True, version="v99.0.0")


@pytest.mark.parametrize("action", ["queue", "calendar", "storage", "tutor", "read"])
def test_workspace_not_ready(monkeypatch, action):
    monkeypatch.setattr(app, "s", None)
    result = post(action)
    assert result.status_code == 503
    assert "尚未就绪" in result.json["error"]


def test_refresh_rejects_account_switch_before_commit(s, monkeypatch):
    from types import SimpleNamespace

    def switched():
        monkeypatch.setattr(app, "s", None)
        return []

    s.client = SimpleNamespace(resources=switched)
    original = list(s.items)
    with pytest.raises(ValueError, match="账号已更换"):
        app.refresh_courses(s)
    assert list(s.items) == original


def test_concurrent_readers_share_download(s):
    from concurrent.futures import ThreadPoolExecutor
    from types import SimpleNamespace
    from threading import Event

    calls = []
    ready, release = Event(), Event()

    def fetch(item):
        calls.append(item["id"])
        ready.set()
        assert release.wait(5)
        return b"same"

    s.client = SimpleNamespace(download=fetch)
    (s.root / s.items["f4"]["rev"]).unlink()
    with ThreadPoolExecutor(2) as pool:
        first = pool.submit(s.file, "f4")
        assert ready.wait(5)
        second = pool.submit(s.file, "f4")
        release.set()
        assert first.result() == second.result() == b"same"
    assert calls == ["f4"]


def test_detached_analysis_rejects_manual_change(s, monkeypatch):
    import service
    from concurrent.futures import ThreadPoolExecutor
    from threading import Event

    started, finish = Event(), Event()
    def extract(*args):
        started.set()
        assert finish.wait(5)
        return {"rules": [["格式", "docx", "模型"]]}

    monkeypatch.setattr(service, "extract", extract)
    s.items["a1"]["pending"] = True
    def analyze():
        with app.app.test_client() as client:
            return client.post("/api/analyze", json={"id": "a1"}, headers={"X-Canvas": "local"})
    with ThreadPoolExecutor(1) as pool:
        result = pool.submit(analyze)
        assert started.wait(5)
        try:
            assert app.lock.acquire(timeout=1)
            try:
                s.items["a1"].update(edited=True, rules=[["格式", "pdf", "手动"]])
            finally:
                app.lock.release()
        finally:
            finish.set()
        assert result.result().status_code == 400
    assert s.items["a1"]["rules"][0][1] == "pdf"


def test_job_cancellation_during_analysis(s, monkeypatch):
    import workflows
    job = dict(id="j", lines=["要求"], ids=["a1"], status="等待", log=[])
    s.s["jobs"] = {"j": job}
    def interrupt(view, staged):
        job["status"] = "已取消"
        staged.update(status="完成")
        view.items["a1"]["rules"] = [["格式", "bad", "过期"]]
    monkeypatch.setattr(workflows, "advance", interrupt)
    app.advance_job(s, job)
    assert job["status"] == "已取消"
    assert s.items["a1"].get("rules") != [["格式", "bad", "过期"]]


def test_background_index_only_reads_local_revision(s):
    import time
    s.items.clear()
    for i in range(2):
        s.items[str(i)] = dict(id=str(i), kind="f", rev=str(i)*24, name="file.txt")
    (s.root / ("1"*24)).write_text("lecture notes", "utf8")
    app.index_cached(s)
    for _ in range(200):
        if not s.index_busy:
            break
        time.sleep(.01)
    assert not s.index_busy
    assert s.items["1"]["parts"][0][1] == "lecture notes"
    assert "error" not in s.items["0"] and "parts" not in s.items["0"]


def test_exit_drains_current_index_without_starting_next(s, monkeypatch):
    import threading
    stopping = threading.Event()
    monkeypatch.setattr(app, "index_stopping", stopping)
    s.items.clear()
    for i in ("1", "2"):
        s.items[i] = dict(id=i, kind="f", rev=i * 24, name="notes.txt")
        (s.root / (i * 24)).write_text("notes", "utf8")
    workers = []
    parse = app.Service.parse_files

    def observe(obj, rows):
        workers.append(threading.current_thread())
        stopping.set()
        return parse(obj, rows)

    monkeypatch.setattr(app.Service, "parse_files", observe)
    app.index_cached(s)
    assert stopping.wait(5)
    workers[0].join(5)
    assert not workers[0].daemon and not s.index_busy
    assert s.items["1"]["parts"][0][1] == "notes"
    app.index_cached(s)
    assert not s.index_busy and "parts" not in s.items["2"] and len(workers) == 1

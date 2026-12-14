from flask import Response, Flask, request, jsonify, send_file, abort
from io import BytesIO
from threading import RLock
from copy import copy
import json
from service import Service, uid
from intelligence import check, search
from documents import render
from skills import route
from guidance import events
import zipfile
from pathlib import Path
import requests

app = Flask(__name__)
app.config.update(
    MAX_CONTENT_LENGTH=50 * 1024 * 1024, TRUSTED_HOSTS=["localhost", "127.0.0.1"]
)
s = None
lock = RLock()


@app.before_request
def guard():
    if request.method == "POST" and request.headers.get("X-Canvas") != "local":
        abort(403)


@app.get("/")
def home():
    return app.send_static_file("index.html")


@app.get("/file/<id>")
def file(id):
    if s is None or id not in s.items:
        abort(404)
    f = s.get(id, "f")
    with lock:
        try:
            raw = s.file(id)
        except (requests.RequestException, OSError, ValueError):
            abort(502, "文件读取失败，请同步后重试")
    return send_file(
        BytesIO(raw),
        download_name=f["name"],
        mimetype="application/pdf"
        if f["name"].lower().endswith(".pdf")
        else "application/octet-stream",
    )


@app.get("/zip/<token>")
def export(token):
    if s is None or token not in s.s["pending"]:
        abort(404)
    return send_file(
        (s.root / (token + ".zip")).resolve(),
        as_attachment=True,
        download_name="Canvas.zip",
    )


@app.get("/export/<token>/<int:index>")
def export_entry(token, index):
    if s is None or s.s["pending"].get(token, {}).get("result", {}).get("zip") != token:
        abort(404)
    with zipfile.ZipFile(s.root / (token + ".zip")) as z:
        files = z.infolist()
        if index >= len(files):
            abort(404)
        return send_file(
            BytesIO(z.read(files[index])),
            mimetype="application/octet-stream",
            as_attachment=True,
            download_name=Path(files[index].filename).name,
        )


@app.get("/sample/<int:i>")
def sample(i):
    return send_file(
        BytesIO(render("研究背景\n实验结果" + ("" if i == 1 else "\n方法比较"))),
        download_name="错误.pdf" if i == 0 else "学号_姓名.pdf",
        as_attachment=True,
    )


@app.post("/api/<action>")
def api(action):
    global s
    try:
        d = request.get_json(silent=True) or {}
        if action in ("chat", "rank", "answer") and d.get("staged"):
            # Service.save atomically replaces this file. A query can read the
            # last completed snapshot even while a large scan holds the writer lock.
            if s is None or not s.db.exists():
                raise ValueError("请先同步课程")
            snapshot = copy(s)
            snapshot.s = json.loads(snapshot.db.read_text("utf8"))
            snapshot.items = snapshot.s["items"]
            if action == "answer":
                for i in d["ids"]:
                    snapshot.get(i, "f")
                return Response(
                    events(snapshot, d["q"], d["ids"]),
                    mimetype="application/x-ndjson",
                    headers={"Cache-Control": "no-store"},
                )
            if action == "rank":
                files = [snapshot.get(i, "f") for i in d["ids"]]
                return jsonify(search(files, d["q"]))
            return jsonify(route(snapshot, d["q"], d["context"], staged=True))
        with lock:
            first = s is None
            if first:
                s = Service()
            if action == "manifest":
                token = d["token"]
                if s.s["pending"].get(token, {}).get("result", {}).get("zip") != token:
                    raise PermissionError("请先确认导出")
                with zipfile.ZipFile(s.root / (token + ".zip")) as z:
                    return jsonify([Path(x).name for x in z.namelist()])
            if action == "preview":
                p = s.s["pending"].get(d["token"])
                if not p or "result" in p:
                    raise ValueError("确认已失效")
                return jsonify(token=d["token"], preview=p)
            if action == "sync":
                s.sync(d.get("update"))
            elif action == "state":
                if first or not s.items:
                    s.sync()
            elif action == "analyze":
                x = s.items.get(d["id"])
                if not x or x["kind"] not in ("a", "n"):
                    raise PermissionError("无权访问")
                s.analyze(x)
                s.save()
                return jsonify(s.public()["items"][x["id"]])
            elif action == "index":
                s.index(d["ids"])
            elif action == "check":
                a = s.get(request.form["id"], "a")
                s.analyze(a)
                f = request.files["file"]
                raw = f.read()
                result = check(a, f.filename, raw)
                draft = dict(
                    id=a["id"],
                    rev=a["rev"],
                    version=uid(),
                    name=Path(f.filename).name,
                    size=len(raw),
                )
                (s.root / draft["version"]).write_bytes(raw)
                s.s["draft"] = draft
                s.save()
                return jsonify(**result, draft=draft)
            elif action == "search":
                return jsonify(search(s.index(d["ids"]), d["q"]))
            elif action == "parts":
                return jsonify(s.get(d["id"], "f").get("parts", []))
            elif action == "chat":
                return jsonify(route(s, d["q"], d["context"]))
            elif action == "prepare":
                return jsonify(s.prepare(d["op"], d["ids"], d["params"]))
            elif action == "cancel":
                if "result" not in s.s["pending"].get(d["token"], {}):
                    s.s["pending"].pop(d["token"], None)
                    s.save()
            elif action == "confirm":
                return jsonify(s.confirm(d["token"], d["preview"]))
            else:
                raise ValueError("未知操作")
            return jsonify(s.public())
    except PermissionError as e:
        return jsonify(error=str(e)), 403
    except requests.RequestException as e:
        return jsonify(
            error="连接失败，请核对平台记录与配置："
            + type(e).__name__
            + (str(e.response.status_code) if e.response is not None else "")
        ), 502
    except (ValueError, KeyError, TypeError, OSError) as e:
        return jsonify(
            error=str(e) if isinstance(e, ValueError) else "参数缺失或记录不可用"
        ), 400


if __name__ == "__main__":
    import sys, webbrowser
    from werkzeug.serving import make_server

    server = make_server("127.0.0.1", 5178, app, threaded=True)
    url = "http://127.0.0.1:5178"
    print(url, flush=True)
    if "--open" in sys.argv:
        import subprocess, shutil

        if shutil.which("cmd.exe"):
            subprocess.Popen(["cmd.exe", "/c", "start", "", url])
        else:
            webbrowser.open(url)
    server.serve_forever()

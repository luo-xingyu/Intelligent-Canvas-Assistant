import os, re, requests
from urllib.parse import urljoin
from bs4 import BeautifulSoup


def course_week(label):
    """Only use explicit week names, never infer a week from module position."""
    match = re.search(
        r"(?:(?<![A-Za-z])week[ _-]*|(?:^|[^A-Za-z])W\s*)(\d{1,2})(?!\d)|第\s*(\d{1,2}|[一二三四五六七八九十]{1,3})\s*周",
        label,
        re.I,
    )
    if not match:
        return 0
    value = match[1] or match[2]
    if value.isdigit():
        return int(value)
    for n in range(1, 61):
        tens, ones = divmod(n, 10)
        digits = " 一二三四五六七八九"
        prefix = (digits[tens] if tens > 1 else "") + "十" if tens else ""
        if value == prefix + digits[ones].strip():
            return n
    return 0


def description(html, base):
    """Rebuild a small safe subset of Canvas HTML, dropping executable attributes."""
    from html import escape
    from bs4 import NavigableString, Comment
    from urllib.parse import urlsplit

    allowed = set(
        "p strong b i em u s del ol ul li blockquote pre code h1 h2 h3 h4 h5 h6 table thead tbody tr th td sup sub".split()
    )

    def emit(node):
        if isinstance(node, Comment):
            return ""
        if isinstance(node, NavigableString):
            return escape(str(node))
        tag = node.name
        if tag in ("script", "style", "iframe", "object", "svg", "math", "template"):
            return ""
        if tag in ("br", "hr"):
            return "<" + tag + ">"
        body = "".join(emit(child) for child in node.children)
        if tag == "a":
            url = urljoin(base + "/", node.get("href") or "")
            if urlsplit(url).scheme == "https":
                return (
                    '<a href="'
                    + escape(url, quote=True)
                    + '" target="_blank" rel="noopener noreferrer">'
                    + body
                    + "</a>"
                )
        if tag == "span" and re.search(
            r"font-weight:\s*(bold|[6-9]00)", node.get("style", "")
        ):
            tag = "strong"
        if tag == "div":
            tag = "p"
        return f"<{tag}>{body}</{tag}>" if tag in allowed else body

    return emit(BeautifulSoup(html or "", "html.parser"))


def clean(html):
    return BeautifulSoup(html or "", "html.parser").get_text(" ", strip=True)


class Canvas:
    def __init__(self):
        self.base = os.environ["CANVAS_URL"].rstrip("/")
        self.auth = {"Authorization": "Bearer " + os.environ["CANVAS_TOKEN"]}
        if not self.base.startswith("https://") or not os.environ["CANVAS_TOKEN"]:
            raise ValueError("请配置 Canvas HTTPS 地址和令牌")

    def call(self, path, method="GET", **kwargs):
        url = urljoin(self.base + "/api/v1/", path)
        if not url.startswith(self.base + "/"):
            raise ValueError("拒绝跨站 API")
        r = requests.request(method, url, headers=self.auth, timeout=35, **kwargs)
        r.raise_for_status()
        return r

    def all(self, path, **params):
        while path:
            r = self.call(path, params=dict(per_page=100, **params))
            yield from r.json()
            path = r.links.get("next", {}).get("url")
            params = {}

    def resume(self, f, part, progress):
        from downloads import fetch

        url = f["download"] or ""
        if not url.startswith("https://"):
            raise ValueError("Canvas 暂未开放此文件下载")
        fetch(
            url,
            part,
            progress,
            self.auth if url.startswith(self.base + "/") else {},
            redirects=True,
        )

    def download(self, f):
        url = f["download"] or ""
        if not url.startswith("https://"):
            raise ValueError("Canvas 暂未开放此文件下载")
        r = requests.get(
            url,
            headers=self.auth if url.startswith(self.base + "/") else {},
            timeout=45,
        )
        r.raise_for_status()
        return r.content

    def resources(self):
        from concurrent.futures import ThreadPoolExecutor

        courses = list(
            self.all("courses", enrollment_state="active", enrollment_type="student", **{"include[]": "term"})
        )
        self.course_terms = {
            str(c["id"]): (c.get("term") or {}).get("name", "") for c in courses
        }
        self.course_names = {str(c["id"]): c["name"] for c in courses}
        with ThreadPoolExecutor(max_workers=3) as pool:
            for rows in pool.map(
                lambda course: list(self.course_resources(course)), courses
            ):
                yield from rows

    def optional(self, path, *, unavailable=(403, 404), **params):
        try:
            return list(self.all(path, **params))
        except requests.HTTPError as e:
            if e.response is None or e.response.status_code not in unavailable:
                raise
            return []

    def video_tools(self, cid):
        if self.base != "https://oc.sjtu.edu.cn" or cid not in getattr(
            self, "course_names", {}
        ):
            raise PermissionError("该课程不在当前账号的交大课程中")
        tools = []
        for tab in self.all(f"courses/{int(cid)}/tabs"):
            match = re.fullmatch(r"context_external_tool_(\d+)", tab.get("id", ""))
            if not match or tab.get("hidden"):
                continue
            label = tab.get("label", "")
            if match[1] not in ("8329", "18717") and not re.search(
                "课堂视频|课程录播|课程录屏|课堂录播|课程回放", label
            ):
                continue
            tools.append(dict(label=label or "课堂视频", tool=match[1]))
        return tools

    def course_metadata(self, base):
        modules = {}
        for m in self.optional(base + "modules", **{"include[]": "items"}):
            entries = m.get("items") or []
            if len(entries) < m.get("items_count", 0):
                entries = self.optional(base + f"modules/{m['id']}/items")
            for entry in entries:
                if entry.get("type") == "File":
                    modules.setdefault(entry.get("content_id"), []).append(
                        m["name"] + " · " + entry.get("title", "")
                    )
        comments = {}
        for sub in self.optional(
            base + "students/submissions",
            **{"student_ids[]": "self", "include[]": "submission_comments"},
        ):
            messages = [
                c.get("comment", "")
                for c in sub.get("submission_comments", [])
                if c.get("author_id") != sub.get("user_id") and c.get("comment")
            ]
            if messages:
                comments[sub["assignment_id"]] = "\n".join(messages)
        return modules, comments

    def course_resources(self, c):
        cid = c["id"]
        base = f"courses/{cid}/"

        def row(k, x, name, **kw):
            return dict(
                id=f"{k}{cid}-{x['id']}",
                cid=cid,
                remote=x["id"],
                course=c["name"],
                kind=k,
                name=name,
                version=x.get("updated_at"),
                url=x.get("html_url", ""),
                **kw,
            )

        modules, comments = self.course_metadata(base)
        linked = set()
        for a in self.all(base + "assignments", **{"include[]": "submission"}):
            s = a.get("submission") or {}
            links = re.findall(r"/files/(\d+)", a.get("description") or "")
            links = list(dict.fromkeys(links))
            linked.update(links)
            yield row(
                "a",
                a,
                a["name"],
                due=a.get("due_at"),
                submitted=s.get("submitted_at"),
                attempts=s.get("attempt"),
                allowed=a.get("allowed_attempts"),
                rubric=[dict(name=r.get("description", ""), points=r.get("points"),
                             detail=clean(r.get("long_description") or ""))
                        for r in a.get("rubric") or []],
                submittedFiles=[{"name": f.get("display_name") or f.get("filename", ""),
                                 "id": str(f["id"])} for f in s.get("attachments") or []
                                if str(f.get("id")).isdigit()],
                body=clean(a.get("description")),
                rich=description(a.get("description"), self.base),
                attachments=[f"f{cid}-{x}" for x in links],
                types=a.get("submission_types", []),
                extensions=a.get("allowed_extensions") or [],
            )
            feedback = comments.get(a["id"], "")
            if s.get("grade") is not None or feedback:
                grade = str(s["grade"]) if s.get("grade") is not None else "尚未评分"
                g = row(
                    "g",
                    a,
                    a["name"],
                    body=grade + ("\n反馈：" + feedback if feedback else ""),
                    feedback=feedback,
                    score=s.get("score"),
                    possible=a.get("points_possible"),
                    late=s.get("late"),
                    group=a.get("assignment_group_id"),
                    omit=bool(a.get("omit_from_final_grade")), excused=bool(s.get("excused")),
                )
                g.update(
                    version=s.get("graded_at"),
                    url=self.base + "/" + base + f"grades#submission_{a['id']}",
                )
                yield g
        for a in self.all(base + "discussion_topics", only_announcements="true"):
            yield row(
                "n",
                a,
                a["title"],
                body=clean(a["message"]),
                posted=a.get("posted_at") or a.get("created_at"),
            )
        folders = {
            f["id"]: f.get("full_name", "").partition("/")[2]
            for f in self.optional(base + "folders")
        }
        # Canvas can deny the course file listing while assignments and
        # announcements remain readable with the same token.
        files = self.optional(base + "files", unavailable=(401, 403, 404))
        for fid in sorted(linked - {str(f["id"]) for f in files}):
            try:
                extra = self.call("files/" + fid).json()
                if extra.get("url") and not extra.get("locked_for_user"):
                    files.append(extra)
            except requests.HTTPError as exc:
                if exc.response is None or exc.response.status_code not in (401, 403, 404):
                    raise
        for f in files:
            name = f["display_name"].replace("/", "_").replace(chr(92), "_")
            module = " / ".join(modules.get(f["id"], []))
            label = module + " " + name
            category = "其他"
            for pattern, kind in [
                ("实验|lab", "实验资料"),
                ("试题|试卷|exam", "试题"),
                ("阅读|论文|paper", "阅读材料"),
                ("课件|幻灯|slides?|pptx?$", "课件"),
                ("讲义|lecture|notes?|pdf$", "讲义"),
                ("视频|mp4$", "视频"),
            ]:
                if re.search(pattern, label, re.I):
                    category = kind
                    break
            item = row(
                "f",
                f,
                name,
                week=course_week(label),
                category=category,
                module=module,
                folder=folders.get(f.get("folder_id"), ""),
                download=f.get("url", ""),
                size=f.get("size"),
                modified=f.get("modified_at"),
            )
            item["url"] = self.base + "/" + base + "files/" + str(f["id"])
            yield item

    def planner(self, a, todo, remote=None, delete=False):
        path = "planner_notes" + ("/" + str(int(remote)) if remote else "")
        if delete:
            self.call(path, "DELETE", allow_redirects=False).raise_for_status()
            return
        payload = dict(
            title=a["name"],
            details=todo["action"] + "\n" + todo["place"],
            course_id=a["cid"],
            todo_date=todo["at"],
        )
        response = self.call(
            path, "PUT" if remote else "POST", json=payload, allow_redirects=False
        )
        return int(response.json()["id"])

    def submission(self, a):
        return self.call(
            f"courses/{a['cid']}/assignments/{a['remote']}/submissions/self"
        ).json()

    def submit(self, a, name, raw):
        path = f"courses/{a['cid']}/assignments/{a['remote']}/submissions"
        u = self.call(
            path + "/self/files", "POST", data={"name": name, "size": len(raw)}
        ).json()
        if not u["upload_url"].startswith("https://"):
            raise ValueError("上传地址无效")
        r = requests.post(
            u["upload_url"],
            data=u["upload_params"],
            files={"file": (name, raw)},
            timeout=90,
            allow_redirects=False,
        )
        if r.is_redirect:
            r = self.call(urljoin(r.url, r.headers["Location"]))
        r.raise_for_status()
        return self.call(
            path,
            "POST",
            data={
                "submission[submission_type]": "online_upload",
                "submission[file_ids][]": r.json()["id"],
            },
        ).json()

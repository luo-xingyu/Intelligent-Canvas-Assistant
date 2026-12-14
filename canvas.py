import os, re, requests
from urllib.parse import urljoin
from bs4 import BeautifulSoup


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

    def download(self, f):
        url = f["download"]
        if not url.startswith("https://"):
            raise ValueError("下载地址无效")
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
            self.all("courses", enrollment_state="active", enrollment_type="student")
        )
        with ThreadPoolExecutor(max_workers=3) as pool:
            for rows in pool.map(
                lambda course: list(self.course_resources(course)), courses
            ):
                yield from rows

    def optional(self, path, **params):
        try:
            return list(self.all(path, **params))
        except requests.HTTPError as e:
            if e.response.status_code not in (403, 404):
                raise
            return []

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
                body=clean(a.get("description")),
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
        files = list(self.all(base + "files"))
        for fid in sorted(linked - {str(f["id"]) for f in files}):
            try:
                extra = self.call("files/" + fid).json()
                if extra.get("url") and not extra.get("locked_for_user"):
                    files.append(extra)
            except requests.HTTPError as exc:
                if exc.response.status_code not in (403, 404):
                    raise
        for f in files:
            name = f["display_name"].replace("/", "_").replace(chr(92), "_")
            module = " / ".join(modules.get(f["id"], []))
            label = module + " " + name
            w = re.search(
                r"(?:week\s*|(?:^|[^A-Za-z])W\s*)(\d{1,2})(?!\d)|第\s*(\d{1,2})\s*周",
                label,
                re.I,
            )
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
                week=int(w[1] or w[2]) if w else 0,
                category=category,
                module=module,
                download=f.get("url", ""),
                size=f.get("size"),
            )
            item["url"] = self.base + "/" + base + "files/" + str(f["id"])
            yield item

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

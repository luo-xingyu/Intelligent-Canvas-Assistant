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
        for c in self.all(
            "courses", enrollment_state="active", enrollment_type="student"
        ):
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

            for a in self.all(base + "assignments", **{"include[]": "submission"}):
                s = a.get("submission") or {}
                links = re.findall(r"/files/(\d+)", a.get("description") or "")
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
                if s.get("grade") is not None:
                    g = row("g", a, a["name"], body=str(s["grade"]))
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
                    posted=a.get("posted_at"),
                )
            for f in self.all(base + "files"):
                name = f["display_name"].replace("/", "_").replace(chr(92), "_")
                w = re.search(r"(?:week\s*|第|W)(\d+)", name, re.I)
                item = row(
                    "f",
                    f,
                    name,
                    week=int(w[1]) if w else 0,
                    category="课件" if name.lower().endswith("pptx") else "讲义",
                    download=f["url"],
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

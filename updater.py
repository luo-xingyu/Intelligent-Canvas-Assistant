"""Install only the matching official release asset after explicit approval."""

import json, os, platform, re, subprocess, sys, tempfile, hashlib, shutil
from pathlib import Path
import requests

REPO = "luo-xingyu/Intelligent-Canvas-Assistant"
URL = "https://api.github.com/repos/" + REPO + "/releases/latest"


def target():
    if platform.machine().lower() not in ("amd64", "x86_64"):
        return None
    if sys.platform == "win32":
        return "ZhiKe-Windows-x64-Setup.exe"
    if sys.platform == "linux" and os.getenv("APPIMAGE"):
        return "ZhiKe-Linux-x86_64.AppImage"
    return None


def expected_digest(asset, sums, base, private):
    digest = asset.get("digest")
    if digest:
        if not re.fullmatch(r"sha256:[0-9a-fA-F]{64}", digest):
            raise ValueError("发行摘要格式无效")
        return digest[7:].lower()
    if not sums or sums["browser_download_url"] != base + "SHA256SUMS.txt":
        raise ValueError("缺少官方校验信息")
    if private:
        text = github(
            "api",
            "--hostname",
            "github.com",
            f"repos/{REPO}/releases/assets/{int(sums['id'])}",
            "-H",
            "Accept: application/octet-stream",
        ).decode()
    else:
        r = requests.get(sums["browser_download_url"], timeout=30)
        r.raise_for_status()
        text = r.content.decode()
    entries = re.findall(
        r"^([a-fA-F0-9]{64}) [ *]" + re.escape(asset["name"]) + r"\r?$", text, re.M
    )
    if len(entries) != 1:
        raise ValueError("校验清单缺少唯一匹配的安装包")
    return entries[0].lower()


def github(*args, timeout=30):
    gh = shutil.which("gh")
    if not gh and sys.platform == "win32":
        candidate = Path(os.getenv("ProgramFiles", ".")) / "GitHub CLI/gh.exe"
        if candidate.is_file():
            gh = str(candidate)
    if not gh:
        raise ValueError(
            "未找到公开发行版。私有仓库请安装 GitHub CLI 后运行 gh auth login。"
        )
    try:
        result = subprocess.run(
            [gh, *args],
            capture_output=True,
            timeout=timeout,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
    except subprocess.TimeoutExpired:
        raise ValueError("GitHub 请求超时，请重试")
    if result.returncode:
        raise ValueError("无法读取发行版，请检查 GitHub CLI 登录和仓库权限。")
    return result.stdout


def check(current, install=None):
    try:
        response = requests.get(URL, timeout=15)
        private = response.status_code in (401, 403, 404)
    except requests.RequestException:
        private = True
    if private:
        release = json.loads(
            github(
                "api", "--hostname", "github.com", "repos/" + REPO + "/releases/latest"
            )
        )
    else:
        response.raise_for_status()
        release = response.json()
    name = release["tag_name"]
    if not re.fullmatch(r"v?\d+\.\d+\.\d+", name):
        raise ValueError("没有可比较的稳定版本")
    if tuple(map(int, name.lstrip("v").split("."))) <= tuple(
        map(int, current.split("."))
    ):
        return dict(message="已是最新版本 " + current)
    file = target()
    asset = next((a for a in release.get("assets", []) if a["name"] == file), None)
    sums = next(
        (a for a in release.get("assets", []) if a["name"] == "SHA256SUMS.txt"), None
    )
    if install is None:
        return dict(
            newer=True,
            message="可更新至 " + name,
            notes=(release.get("body") or "")[:900],
            version=name,
            file=file if asset and (asset.get("digest") or sums) else None,
        )
    if not asset or install != name:
        raise ValueError("发行版已变化，请重新检查")
    base = f"https://github.com/{REPO}/releases/download/{name}/"
    url = base + file
    if asset["browser_download_url"] != url:
        raise ValueError("安装包来源无效")
    expected = expected_digest(asset, sums, base, private)
    folder = Path(tempfile.mkdtemp(prefix="zhike-update-"))
    path = folder / file
    digest = hashlib.sha256()
    try:
        if private:
            github(
                "release",
                "download",
                name,
                "--repo",
                "github.com/" + REPO,
                "--pattern",
                file,
                "--dir",
                str(folder),
                timeout=1800,
            )
            with path.open("rb") as src:
                for chunk in iter(lambda: src.read(524288), b""):
                    digest.update(chunk)
        else:
            with (
                requests.get(url, stream=True, timeout=90) as r,
                path.open("xb") as out,
            ):
                r.raise_for_status()
                for chunk in r.iter_content(1024 * 512):
                    out.write(chunk)
                    digest.update(chunk)
        if digest.hexdigest() != expected or path.stat().st_size != asset["size"]:
            raise ValueError("安装包校验失败")
        if file.endswith(".exe"):
            subprocess.Popen([str(path)])
            return dict(message="已校验安装包。请退出知课并跟随安装向导完成升级。")
        old = Path(os.environ["APPIMAGE"])
        with tempfile.NamedTemporaryFile(dir=old.parent, delete=False) as tmp:
            replacement = Path(tmp.name)
        try:
            shutil.copyfile(path, replacement)
            replacement.chmod(0o755)
            backup = old.with_name(old.name + ".previous")
            with tempfile.NamedTemporaryFile(dir=old.parent, delete=False) as saved:
                previous = Path(saved.name)
            try:
                shutil.copy2(old, previous)
                os.replace(previous, backup)
            finally:
                previous.unlink(missing_ok=True)
            os.replace(replacement, old)
        finally:
            replacement.unlink(missing_ok=True)
        shutil.rmtree(folder)
        return dict(message="已更新 AppImage，请退出知课后重新打开。")
    except Exception:
        shutil.rmtree(folder, ignore_errors=True)
        raise

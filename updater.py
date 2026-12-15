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
        return "ZhiKe-x64.msi"
    if sys.platform != "linux":
        return None
    if os.getenv("APPIMAGE"):
        return "ZhiKe-x86_64.AppImage"
    if shutil.which("dpkg"):
        return "ZhiKe-amd64.deb"
    if shutil.which("rpm"):
        return "ZhiKe-x86_64.rpm"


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
    if install is None:
        return dict(
            newer=True,
            message="可更新至 " + name,
            version=name,
            file=file if asset and asset.get("digest") else None,
        )
    if not asset or install != name:
        raise ValueError("发行版已变化，请重新检查")
    url = f"https://github.com/{REPO}/releases/download/{name}/{file}"
    if asset["browser_download_url"] != url or not re.fullmatch(
        "sha256:[0-9a-f]{64}", asset.get("digest") or ""
    ):
        raise ValueError("缺少官方校验信息")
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
        if (
            "sha256:" + digest.hexdigest() != asset["digest"]
            or path.stat().st_size != asset["size"]
        ):
            raise ValueError("安装包校验失败")
        if file.endswith(".msi"):
            args = ["msiexec.exe", "/i", str(path)]
        elif file.endswith(".AppImage"):
            old = Path(os.environ["APPIMAGE"])
            with tempfile.NamedTemporaryFile(dir=old.parent, delete=False) as tmp:
                with path.open("rb") as src:
                    shutil.copyfileobj(src, tmp)
            os.chmod(tmp.name, 0o755)
            os.replace(tmp.name, old)
            shutil.rmtree(folder)
            return dict(message="已更新 AppImage，请退出知课后重新打开。")
        elif shutil.which("pkexec"):
            args = (
                ["pkexec", "apt", "install", "-y", str(path)]
                if file.endswith(".deb")
                else ["pkexec", "dnf", "install", "-y", str(path)]
            )
            if not shutil.which(args[1]):
                raise ValueError("请从发行页下载适合本机的版本")
        else:
            args = ["xdg-open", str(path)]
        subprocess.Popen(args)
        return dict(
            message="安装包已校验，已请求系统安装。请在系统窗口完成授权并重启知课。"
        )
    except Exception:
        shutil.rmtree(folder, ignore_errors=True)
        raise

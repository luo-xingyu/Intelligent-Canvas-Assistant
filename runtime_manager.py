"""User-initiated runtime jobs. No client-supplied paths, packages or commands."""

import base64
import hashlib
import os
from pathlib import Path
import platform
import re
import shutil
import subprocess
import tarfile
import tempfile
import threading

import requests
import school

jobs = {}
lock = threading.RLock()
MODELS = {
    "embedding": "onnx-community/Qwen3-Embedding-0.6B-ONNX",
    "rerank": "Xenova/bge-reranker-base",
}
NAMES = ("browser", "libraries", "embedding", "rerank", "codex", "ocr")


def run(cmd, **opts):
    return subprocess.run(
        cmd,
        capture_output=True,
        timeout=180,
        check=True,
        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        **opts,
    )


def probe_browser(visible=False):
    from playwright.sync_api import sync_playwright

    with sync_playwright() as pw:
        b = school.launch(pw, probe=not visible)
        try:
            page = b.new_page()
            page.goto("about:blank")
            return "Chromium / Chrome / Edge " + b.version
        finally:
            b.close()


# Resolve only the missing shared objects, via the distro's signed package index.
LIBS = {
    "libnspr4.so": "libnspr4",
    "libnss3.so": "libnss3",
    "libnssutil3.so": "libnss3",
    "libsmime3.so": "libnss3",
    "libasound.so.2": "libasound2",
    "libatk-1.0.so.0": "libatk1.0-0",
    "libatk-bridge-2.0.so.0": "libatk-bridge2.0-0",
    "libcups.so.2": "libcups2",
    "libdrm.so.2": "libdrm2",
    "libgbm.so.1": "libgbm1",
    "libxkbcommon.so.0": "libxkbcommon0",
    "libX11.so.6": "libx11-6",
    "libXcomposite.so.1": "libxcomposite1",
    "libXdamage.so.1": "libxdamage1",
    "libXfixes.so.3": "libxfixes3",
    "libXrandr.so.2": "libxrandr2",
    "libxcb.so.1": "libxcb1",
    "libpango-1.0.so.0": "libpango-1.0-0",
    "libcairo.so.2": "libcairo2",
    "libatspi.so.0": "libatspi2.0-0",
    "libXext.so.6": "libxext6",
    "libXrender.so.1": "libxrender1",
    "libpixman-1.so.0": "libpixman-1-0",
    "libwayland-server.so.0": "libwayland-server0",
    "libXau.so.6": "libxau6",
    "libXdmcp.so.6": "libxdmcp6",
    "libfribidi.so.0": "libfribidi0",
    "libthai.so.0": "libthai0",
    "libdatrie.so.1": "libdatrie1",
    "libharfbuzz.so.0": "libharfbuzz0b",
    "libgraphite2.so.3": "libgraphite2-3",
    "libxcb-render.so.0": "libxcb-render0",
    "libxcb-shm.so.0": "libxcb-shm0",
    "libfontconfig.so.1": "libfontconfig1",
    "libfreetype.so.6": "libfreetype6",
}


def libraries(exe, progress):
    if os.name == "nt" or not shutil.which("ldd"):
        return
    seen = set()
    while True:
        out = run(
            ["ldd", exe], env=dict(school.browser_env() or os.environ, LC_ALL="C")
        ).stdout.decode()
        missing = set(re.findall(r"(\S+) => not found", out)) - seen
        if not missing:
            return
        if not shutil.which("apt-get"):
            raise ValueError("缺少图形库，请选择授权安装系统组件。")
        pkgs = set()
        for lib in missing:
            name = LIBS.get(lib)
            if not name:
                continue
            newer = name + "t64"
            if subprocess.run(["apt-cache", "show", newer], capture_output=True).stdout:
                name = newer
            pkgs.add(name)
        if not pkgs:
            raise ValueError("仍缺少图形库，请选择授权安装系统组件。")
        progress("正在补齐 " + str(len(pkgs)) + " 个浏览器依赖包")
        with tempfile.TemporaryDirectory() as tmp:
            run(["apt-get", "download", *sorted(pkgs)], cwd=tmp)
            (Path.home() / ".local/share/zhike/browser").mkdir(
                parents=True, exist_ok=True
            )
            for pkg in Path(tmp).glob("*.deb"):
                run(
                    [
                        "dpkg-deb",
                        "-x",
                        str(pkg),
                        str(Path.home() / ".local/share/zhike/browser"),
                    ]
                )
        seen.update(missing)


def install_browser(progress):
    from playwright._impl._driver import compute_driver_executable
    from playwright.sync_api import sync_playwright

    with sync_playwright() as pw:
        exe = Path(pw.chromium.executable_path)
    if not exe.is_file():
        progress("正在下载 Chromium")
        cmd = [*compute_driver_executable(), "install", "chromium", "--no-shell"]
        with subprocess.Popen(
            cmd,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            encoding="utf8",
            errors="replace",
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        ) as proc:
            for line in proc.stdout:
                match = re.search(r"(\d+)% of (.+)", line)
                if match:
                    progress("正在下载 " + match[2], int(match[1]))
            if proc.wait() and not exe.is_file():
                raise ValueError("浏览器下载失败，请检查网络和可用空间后重试。")
    libraries(str(exe), progress)
    progress("正在试开登录窗口")
    return probe_browser(visible=True)


# Verify artifact integrity against pinned upstream LFS objects before loading.
ARTIFACTS = {
    "embedding": (
        "c25a394dd583836952667c12f008335071b3f43d",
        "def76fb086971c7867b829c23a26261e38d9d74e02139253b38aeb9df8b4b50a",
        "6d0ea863f78b4a84afa3c7fcba1ec341572b5e28121aef77b7092b1dfdf679c7",
    ),
    "rerank": (
        "280bcc27a84e0b898c251e06fddb25171bd9b101",
        "48564c5c7d3fa64d85d95e65414a542385f88b0f128fd8d4163fd7a57f2be05c",
        "2059d8ef0b6e935b4845e11b38c9af9e9e2e7b91f69fc99efe03254e0a7da8d3",
    ),
}


def fetch(url, path, progress, expected, algorithm="sha256"):
    digest = hashlib.new(algorithm)
    with requests.get(url, stream=True, timeout=(15, 90)) as r:
        r.raise_for_status()
        length = int(r.headers.get("Content-Length", 0))
        with path.open("wb") as out:
            for block in r.iter_content(1024 * 512):
                out.write(block)
                digest.update(block)
                progress(
                    f"已下载 {out.tell() // 1048576} MB",
                    int(out.tell() * 100 / length) if length else None,
                )
    if digest.hexdigest() != expected:
        raise ValueError("下载文件校验失败，请重新下载。")


def manage_ocr(op, update):
    """Only extract the three validated weights. Never install downloaded Python code."""
    import documents
    import zipfile

    target = documents.OCR_DIR
    target.parent.mkdir(parents=True, exist_ok=True)
    if target.is_symlink() or (target.exists() and
            any(p.name not in documents.OCR_MODELS.values() or p.is_symlink()
                or not p.is_file() for p in target.iterdir())):
        raise ValueError("识别模型目录中有其他文件，请先检查")
    with tempfile.TemporaryDirectory(dir=target.parent) as tmp:
        stage = Path(tmp) / "new"
        old = Path(tmp) / "previous"
        if op == "repairOCR":
            wheel = Path(tmp) / "model.whl"
            fetch("https://files.pythonhosted.org/packages/ba/12/1e5497183bdbe782dbb91bad1d0d2297dba4d2831b2652657f7517bfc6df/rapidocr_onnxruntime-1.4.4-py3-none-any.whl",
                  wheel, update, "971d7d5f223a7a808662229df1ef69893809d8457d834e6373d3854bc1782cbf")
            stage.mkdir()
            with zipfile.ZipFile(wheel) as package:
                for name in documents.OCR_MODELS.values():
                    (stage / name).write_bytes(package.read("rapidocr_onnxruntime/models/" + name))
            documents.load_reader(stage)
        else:
            documents.load_reader()
        if target.exists():
            target.rename(old)
        try:
            if stage.exists():
                stage.rename(target)
        except OSError:
            if old.exists():
                old.rename(target)
            raise
        documents.reader.cache_clear()


def install_model(key, progress):
    import retrieval

    dest = retrieval.model_dir if key == "embedding" else retrieval.rank_dir
    dest.mkdir(parents=True, exist_ok=True)
    rev, *checks = ARTIFACTS[key]
    with tempfile.TemporaryDirectory(dir=dest) as tmp:
        for file, check in zip(("tokenizer.json", "onnx/model_int8.onnx"), checks):
            target = Path(tmp) / Path(file).name
            fetch(
                f"https://huggingface.co/{MODELS[key]}/resolve/{rev}/{file}",
                target,
                progress,
                check,
            )
        progress("正在验证模型")
        retrieval.validate_model(key, Path(tmp))
        for f in Path(tmp).iterdir():
            f.replace(dest / f.name)
    retrieval.encoder.cache_clear()
    retrieval.ranker.cache_clear()


def install_codex(progress):
    import codex_bridge

    arch = "arm64" if platform.machine().lower() in ("arm64", "aarch64") else "x64"
    system = "win32" if os.name == "nt" else "linux"
    registry = "https://registry.npmjs.org/@openai%2fcodex/"

    def metadata(tag):
        response = requests.get(registry + tag, timeout=20)
        response.raise_for_status()
        return response.json()

    version = metadata("latest")["version"]
    dist = metadata(f"{version}-{system}-{arch}")["dist"]
    if not dist["tarball"].startswith(
        "https://registry.npmjs.org/@openai/codex/-/"
    ) or not dist["integrity"].startswith("sha512-"):
        raise ValueError("Codex 下载源校验失败。")
    dest = codex_bridge.managed_cli()
    dest.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=dest.parent) as tmp:
        archive = Path(tmp) / "cli.tgz"
        fetch(
            dist["tarball"],
            archive,
            progress,
            base64.b64decode(dist["integrity"][7:]).hex(),
            "sha512",
        )
        with tarfile.open(archive, "r:gz") as tar:
            for member in tar:
                if member.isfile() and member.name.endswith(
                    ("/bin/" + dest.name, "/codex/" + dest.name)
                ):
                    binary = Path(tmp) / dest.name
                    with binary.open("wb") as out:
                        shutil.copyfileobj(tar.extractfile(member), out)
                    binary.chmod(0o755)
                    run([str(binary), "--version"])
                    binary.replace(dest)
                    return
    raise ValueError("未找到对应平台的 Codex CLI。")


def system_installer():
    if os.name == "nt" or not Path("/usr/bin/pkexec").exists():
        return None
    if Path("/usr/bin/dnf").exists():
        return ["/usr/bin/pkexec", "/usr/bin/dnf", "install", "-y", "chromium"]
    if Path("/usr/bin/apt-get").exists():
        return [
            "/usr/bin/pkexec",
            "/usr/bin/apt-get",
            "install",
            "-y",
            "libnss3",
            "libnspr4",
            "libgbm1",
            "libasound2t64"
            if subprocess.run(
                ["apt-cache", "show", "libasound2t64"], capture_output=True
            ).stdout
            else "libasound2",
            "libgtk-3-0",
        ]
    return None


def inspect(key, explicit=False):
    import retrieval

    if key == "browser":
        if school.windows_login("probe" if explicit else "scan"):
            return "Windows 浏览器已通过试开" if explicit else "Windows 浏览器可用"
        return probe_browser(visible=explicit)
    if key == "ocr":
        from importlib.metadata import version
        import documents

        if explicit:
            documents.reader()
        return ("RapidOCR 1.4.4 · 独立模型" if documents.OCR_DIR.exists()
                else "RapidOCR " + version("rapidocr_onnxruntime") + " · 内置模型")
    if key == "codex":
        import codex_bridge

        if not codex_bridge.cli():
            return None
        result = codex_bridge.command("--version")
        if result.returncode:
            raise ValueError("无法启动 Codex CLI")
        return result.stdout.strip()[:80]
    if key in MODELS:
        folder = retrieval.model_dir if key == "embedding" else retrieval.rank_dir
        if (
            not (folder / "model_int8.onnx").is_file()
            or not (folder / "tokenizer.json").is_file()
        ):
            return None
        if explicit:
            retrieval.validate_model(key, folder)
        return "已启用" if retrieval.enabled(key) else "已下载 · 未启用"


def work(key, op):
    def update(text, percent=None, state="busy", **extra):
        with lock:
            jobs[key] = dict(text=text, percent=percent, state=state, **extra)

    try:
        if key == "ocr":
            import documents
            if op in ("repairOCR", "removeOCR"):
                manage_ocr(op, update)
            update(inspect(key, op != "scan"), state="ready", managed=documents.OCR_DIR.exists())
            return
        if op == "system":
            cmd = system_installer()
            if not cmd:
                raise ValueError("当前系统无法弹出授权窗口。")
            update("请在系统窗口确认安装")
            run(cmd)
        if op == "install":
            if key == "browser":
                update(install_browser(update), state="ready")
                return
            if key == "codex":
                install_codex(update)
            elif key in MODELS:
                install_model(key, update)
        message = inspect(key, op in ("check", "system", "enable"))
        if key in MODELS and message:
            import retrieval

            if op in ("enable", "disable"):
                folder = (
                    retrieval.model_dir if key == "embedding" else retrieval.rank_dir
                )
                (folder / "enabled").write_text("yes" if op == "enable" else "no")
            update(inspect(key), state="ready", enabled=retrieval.enabled(key))
        else:
            update(message or "未安装", state="ready" if message else "missing")
    except Exception as e:
        if key == "browser":
            msg = school.login_error(e)
            if isinstance(e, ValueError):
                msg = str(e)
            elif isinstance(e, subprocess.SubprocessError):
                msg = "系统组件安装未完成，请检查网络或系统授权。"
            update(
                msg, state="error", system=op == "install" and bool(system_installer())
            )
        elif key == "ocr":
            update("识别模型不可用，请检查网络和磁盘空间后修复。", state="error")
        else:
            update(
                "下载或校验失败，请检查网络与磁盘空间。"
                if op == "install"
                else "组件检测失败，请重新下载。",
                state="error",
            )


def diagnostics():
    """Construct a support report from an allowlist, never from logs or the environment."""
    import sqlite3
    import sys
    from student import VERSION

    with lock:
        components = {
            k: jobs.get(k, {}).get("state", "unchecked")
            for k in NAMES if k != "libraries"
        }
    return dict(version=VERSION, system=platform.system(), architecture=platform.machine(),
                python=platform.python_version(), sqlite=sqlite3.sqlite_version,
                packaged=bool(getattr(sys, "frozen", False) or os.getenv("APPIMAGE")
                              or (Path(__file__).parent / "runtime/python.exe").exists()),
                components=components)


def handle(d):
    op = d.get("op", "status")
    if op == "diagnostics":
        return diagnostics()
    key = d.get("key")
    if key == "libraries":
        key = "browser"
    if op in ("repairOCR", "removeOCR"):
        if key != "ocr" or d.get("confirm") is not True:
            raise ValueError("请确认识别模型变更")
    elif op not in ("status", "scan", "check", "install", "enable", "disable", "system"):
        raise ValueError("未知操作")
    if op not in ("status", "scan") and key not in NAMES:
        raise ValueError("未知组件")
    if op in ("install", "system") and (
        d.get("confirm") is not True
        or key == "ocr"
        or (op == "system" and key != "browser")
    ):
        raise ValueError("请确认安装范围")
    if op in ("enable", "disable") and key not in MODELS:
        raise ValueError("无效的模型设置")
    with lock:
        for name in (
            ["browser", "embedding", "rerank", "codex", "ocr"]
            if op == "scan"
            else []
            if op == "status"
            else [key]
        ):
            if jobs.get(name, {}).get("state") == "busy":
                continue
            jobs[name] = dict(
                state="busy", text="正在准备下载…" if op == "install" else "正在检测…"
            )
            threading.Thread(target=work, args=(name, op), daemon=True).start()
        return dict(jobs=jobs.copy())

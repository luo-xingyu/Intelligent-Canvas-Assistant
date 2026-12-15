# 本地开发

## 环境

在仓库根目录使用 Python 3.12 建立虚拟环境。以下命令使用 Bash；
Windows 可用 PowerShell，并将激活命令换成 `.venv\Scripts\Activate.ps1`。

```sh
python -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements-dev.txt
python -m playwright install chromium
```

## 启动

```sh
python app.py
```

Flask 同时提供 API 和静态前端。访问 http://127.0.0.1:5178，
修改 `static/` 后刷新。首次开发可直接使用演示课程。

桌面启动：Windows 运行 `start.cmd`，Linux 或 WSL 运行 `sh start.sh`。
Windows 和 WSL 需要 .NET Framework x64 编译器及 WebView2 Runtime。
首次构建自动从 NuGet 获取 SDK；WSL 需要启用 Windows 互操作。
原生 Linux 启动脚本会安装 PySide6，需要图形桌面。

## 测试

```sh
python -m pytest
python tests/e2e/smoke_server.py
```

保持演示服务运行，在另一个已激活虚拟环境的终端执行：
```sh
python tests/e2e/test_workspace.py
python tests/e2e/browser_study.py
python tests/e2e/browser_codex.py
```

其他单项脚本位于 `tests/e2e/browser_*.py`。仅在 5181 端口运行隔离演示服务。

## 打包

版本取自根目录 `VERSION`，产物写入 `dist/`。

- Windows / WSL：`python scripts/build_native.py` 编译桌面壳。
- Windows：安装 NSIS 3，创建 `dist/`，编译桌面壳后运行 `makensis scripts/installer.nsi`。
- Windows 自带运行时构建：用 Python 3.12 x64 创建干净的 `.winenv`，
  仅安装 `requirements.txt`。将匹配的官方 Windows embeddable ZIP 放在
  `data/build/python.zip`，执行 `.winenv\Scripts\python.exe scripts\build_windows.py`。
- Linux x86-64：安装 uv、mksquashfs 和 nfpm，设置 `APPIMAGE_RUNTIME`
  为 type-2 runtime 绝对路径，执行 `bash scripts/build_linux.sh`。

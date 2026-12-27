# 本地开发

## 环境
安装 Node.js 22.18 或更高版本（含 npm），在仓库根目录使用 Python 3.12 建立虚拟环境。以下命令使用 Bash；
Windows 可用 PowerShell，并将激活命令换成 `.venv\Scripts\Activate.ps1`。

```sh
python -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements-dev.txt
python -m playwright install chromium
```

## 启动
```sh
python scripts/build_frontend.py
python app.py
```

Flask 同时提供 API 和静态前端。访问 http://127.0.0.1:5178，
默认加载 `static/dist/index.html`。源码启动器首次运行或前端源码更新后会自动构建；安装包无需 Node.js。
前端开发可另开终端，在 `frontend/` 下运行 `npm run dev`，由 Vite 代理 Flask。提交前执行 `npm run typecheck && npm run build`。页面和弹窗使用 React 与 Ant Design；课程、对话、校园服务和设置的交互逻辑位于 `frontend/src/features/`。打包只需构建目录、应用图标与许可文件。

桌面启动：Windows 运行 `start.cmd`，Linux 或 WSL 运行 `sh start.sh`。
Windows 和 WSL 需要 .NET Framework x64 编译器及 WebView2 Runtime。
首次构建自动从 NuGet 获取 SDK；WSL 需要启用 Windows 互操作。
原生 Linux 的启动脚本安装 pywebview。桌面窗口使用系统 Python、PyGObject、
GTK 3 和 WebKit2GTK 4.1（兼容 4.0）。缺少组件时尝试打开默认浏览器。
在 WSLg 下测试 AppImage 时，如果 GTK 启动失败，会优先使用 Windows 的 Chrome 或 Edge 打开独立窗口，后台仍运行在 Linux。
如果默认浏览器也不可用，AppImage 会在 X11 或 XWayland 桌面提示下载 Chromium，确认后打开独立窗口。
诊断信息保存在 `$XDG_DATA_HOME/zhike/desktop.log`（默认 `~/.local/share`）。

## 验收

在项目根目录执行单元测试，检查并构建正式前端，然后启动隔离演示服务：

```sh
python -m pytest tests/unit/
node tests/e2e/gradeMath.mjs
node tests/e2e/profile_backup.mjs
cd frontend
npm run typecheck
npm run build
cd ..
python tests/e2e/smoke_server.py
```

等终端显示 `http://127.0.0.1:5181` 后，在另一个已激活虚拟环境的终端、项目根目录执行：

```sh
python tests/e2e/run_browser.py
```

脚本在每个场景开始前检查演示服务标识，按顺序执行所有 `browser_*.py` 和 `test_workspace.py`。不要并行运行：同一作业只保留一份当前草稿，另一个场景上传文件会让原预览失效。失败时查看最后打印的脚本名和断言，重启演示服务可重置临时数据。结束后在服务终端按 Ctrl+C。

演示环境验证提交预览与取消。录屏、云盘和 Codex CLI 使用模拟接口验证界面交互，真实账号授权和传输需另行验收。

## 打包
两个平台均需先运行 `python scripts/build_frontend.py`。版本取自根目录 `VERSION`，产物写入 `dist/`。

Windows x64：安装 Python 3.12 和 NSIS 3，在 PowerShell 中执行：

```powershell
python scripts/build_windows.py
makensis "/DVERSION=$(Get-Content VERSION)" scripts/installer.nsi
```

Linux x86-64：在 Ubuntu 22.04 安装 uv、binutils 和 squashfs-tools。
将 AppImage 官方 type-2 runtime 的绝对路径赋给 `APPIMAGE_RUNTIME`，
执行 `bash scripts/build_linux.sh`，再运行 `dist/ZhiKe-Linux-x86_64.AppImage --self-test`。
无 FUSE 时在参数前加 `--appimage-extract-and-run`。

GitHub Actions 手动运行仅构建、验收并生成 SHA256SUMS.txt。
推送与 VERSION 一致的 vX.Y.Z 标签才会发布两个安装包和校验清单。

## 5.0 数据迁移与窗口验证

用 `python scripts/check_profile_upgrade.py "/path/to/account/state.json"` 演练升级。脚本只读取指定文件，在临时目录里迁移，核对所有字段、资料顺序和原文件，再输出条目数和计时。它不会启动账号同步或后台任务。正式升级前需退出旧程序并备份完整数据目录；如需回退，先保留新版目录，再用旧版和升级前的备份恢复，不要让两个版本共享写入目录。

`profile_store.py` 是账号数据库的读写入口。课程状态和传输队列分开保存。云盘归档由 `archive_jobs.py` 调度，需同时匹配 Canvas 账号、云盘空间和文件版本。迁移的未完成上传默认暂停。自动化测试使用隔离空间；真实云盘测试须得到用户同意后再创建测试目录。

`native/tauri` 是独立验证窗口，不进入安装包。使用 Rust 工具链和本机 WebView 开发依赖，执行 `cargo build --manifest-path native/tauri/Cargo.toml`，再运行 `python tests/e2e/tauri_window.py`。测试自行启动隔离的 5181 服务，打开生产前端并点击课程列表。CI 配置见 `.github/workflows/desktop-preview.yml`。此检查不覆盖学校登录、系统托盘或个人账号数据迁移。

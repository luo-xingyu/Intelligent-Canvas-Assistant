<div align="center">
  <img src="static/zhike.svg" width="72" height="72" alt="ZhiKe Logo" />
  <h1>知课 · ZhiKe</h1>
  <p>面向上海交通大学 Canvas 的学生端本地学习与 AI 桌面助手</p>
  <p>
    <a href="https://github.com/luo-xingyu/Intelligent-Canvas-Assistant/releases/latest">
      <img src="https://img.shields.io/github/v/release/luo-xingyu/Intelligent-Canvas-Assistant?label=Release&color=0D9488" alt="Latest Release" />
    </a>
    <img src="https://img.shields.io/badge/Platform-Windows%20%7C%20Linux%20%7C%20WSL-475569" alt="Platform" />
    <img src="https://img.shields.io/badge/Frontend-React%20%2B%20Ant%20Design%205-1677FF" alt="Frontend" />
  </p>
</div>

<p align="center">
  <img src="docs/screenshots/overview-light.png" alt="学习概览（浅色）" width="48%" />
  &nbsp;
  <img src="docs/screenshots/files-dark.png" alt="课程资料（深色）" width="48%" />
</p>

## 核心特性

- **课程聚合与 DDL 概览**：汇总所有活跃课程的待交作业、公告、成绩与未来 7 日截止时间轴；支持进入单门课程聚合查看作业、资料、公告、成绩与录屏。
- **作业中心与草稿自查**：保留教师原文排版与附件预览，支持提取格式、命名、篇幅与章节要求；拖入本地草稿即可逐项核对并定位证据，预览确认后再决定是否提交。
- **课程资料与 Quick Look 预览**：支持按课程目录树浏览、按文件名或**课件正文**跨课检索、星标收藏、批量下载与合并导出；支持空格键 Quick Look 快速预览 PDF、Office、代码、视频与压缩包内容。
- **随课 AI 助手与技能工作流**：支持引用多份课程资料流式问答并回溯原文出处，可在**校内模型（如 SJTU API）**与 **Codex CLI** 之间一键切换，支持自定义自动化技能与 MCP 工具接入。
- **校园服务直连**：
  - **课程录屏**：按课次筛选并批量下载多机位录像、SRT 字幕与课堂截图 PDF，桌面端内置「随堂笔记」。
  - **交大云盘**：浏览个人目录并直接上传课程文件，支持关联云盘客户端本地同步文件夹。
- **学习日历、成绩试算与主题定制**：内置月/周/日程三视图、复习计划编排与 `.ics` 导出；支持**浅色 / 深色 / 跟随系统**、6 套预设主题色（含交大绯红、青黛绿等）+ 自定义取色、舒适/紧凑密度及字号调节。

## 下载与安装

前往 [GitHub Releases](https://github.com/luo-xingyu/Intelligent-Canvas-Assistant/releases/latest) 下载对应平台安装包：

- **Windows（x64）**：下载 `ZhiKe-Windows-x64-Setup.exe`，双击运行安装向导。
- **Linux（x86-64）**：下载 `ZhiKe-Linux-x86_64.AppImage`，右键打开文件属性，在「权限」里允许作为程序执行，然后双击启动。桌面窗口使用系统 GTK 3 和 WebKit2GTK。
- **WSL 2（x64）**：已有 WSL 发行版的 Windows 用户可下载 `ZhiKe-WSL-x64.zip`，解压到 Windows 本地文件夹，双击 `start-wsl.cmd`。首次启动会在 WSL 用户目录展开运行环境，不需要另装 Python 或 Node.js。没有使用 WSL 的习惯，直接选 Windows 安装版就好。

## 快速上手

1. **连接 Canvas**：前往 [SJTU Canvas 账户设置](https://oc.sjtu.edu.cn/profile/settings) →「已批准的集成」生成访问令牌，填入知课的 **设置 → Canvas 账号**，点击「测试连接」并「保存并同步」。
2. **配置 AI（可选）**：不配置 AI Key 也可完整使用课程、资料、日历与录屏功能；如需 AI 问答与智能自查，可在 **设置 → AI 模型** 填写校内模型地址（`https://models.sjtu.edu.cn/api/v1`）与 API Key，或在 **外部助手与 MCP** 中接入已登录的 Codex CLI。
3. **开启提醒（可选）**：在 **设置 → 同步与提醒** 中设置同步间隔、DDL 提前提醒时间及后台常驻。

### 连接交大云盘和课程录屏

在「校园服务」里选择「交大云盘 → 连接并浏览目录」或「课程录屏 → 选择课次批量下载」，点击登录，在新窗口完成学校认证。两个服务需要分别登录，浏览器组件只需准备一次。

知课会先试用现有浏览器。WSL 优先打开 Windows 上的 Edge 或 Chrome，无法使用时再尝试 WSLg。若没有可用浏览器，选择「下载并继续」，确认后会下载 Chromium（约 210 MB），完成后自动回到登录。Ubuntu / Debian 会先尝试将缺少的图形库放到用户目录；如需系统权限，会另行询问。Linux 需要可显示窗口的桌面环境。

### 管理运行环境

打开 **设置 → 关于与更新 → 运行环境**，点击「试开窗口」可以单独检查登录浏览器。下载失败时可在这里重试。图片文字识别随应用安装，以下组件按需下载：

- **本地向量检索**（Qwen3-Embedding-0.6B，约 625 MB）：记不清原文时，按意思找资料。
- **本地精排**（BGE Reranker Base，约 296 MB）：把更贴近问题的段落排在前面。两个模型下载后可分别启用或停用，停用不会删除文件。
- **Codex CLI**：已有客户端可以直接检测；没有时可在此下载。账号授权和 MCP 连接在「外部助手与 MCP」中检查。

### 常用快捷键

| 快捷键 | 功能 |
| :--- | :--- |
| `Ctrl + K` / `Cmd + K` | 打开全局命令面板，快速搜索课程、作业、资料与页面 |
| `Space` | 在资料列表选中文件后打开 Quick Look 快速预览 |
| `↑` / `↓` | 在 Quick Look 预览中切换上一份 / 下一份文件 |
| `Esc` | 关闭当前预览或弹窗 |

## 从源码运行

需要 **Python 3.12** 与 **Node.js 22**：

- **Windows**：双击 `start.cmd`（WSL 用户在 Windows 中双击 `start-wsl.cmd`）
- **Linux**：在项目根目录执行 `sh start.sh`

首次启动会自动安装依赖并构建前端。完整的本地开发、测试与打包说明见 [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md)。

## 致谢

- 校园服务与外部助手交互参考了 [SJTU-Canvas-Helper](https://github.com/Okabe-Rintarou-0/SJTU-Canvas-Helper)，特此致谢。
- 第三方组件许可：[WebView2](native/windows/LICENSE.txt) · [Lucide](static/LUCIDE-LICENSE.txt) · [KaTeX](static/math/LICENSE)

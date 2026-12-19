<div align="center">
  <img src="static/zhike.svg" width="72" height="72" alt="ZhiKe Logo" />
  <h1>知课 · ZhiKe</h1>
  <p>面向上海交通大学 Canvas 的学生端本地学习与 AI 桌面助手</p>
  <p>
    <a href="https://github.com/luo-xingyu/Intelligent-Canvas-Assistant/releases/latest">
      <img src="https://img.shields.io/badge/Release-Latest-0D9488" alt="Latest Release" />
    </a>
    <img src="https://img.shields.io/badge/Platform-Windows%20%7C%20Linux-475569" alt="Platform" />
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
  - **交大云盘**：预览云盘文件、批量上传和下载，为每门课指定默认上传目录。
- **学习日历、成绩试算与主题定制**：内置月/周/日程三视图、复习计划编排与 `.ics` 导出；支持**浅色 / 深色 / 跟随系统**、6 套预设主题色（含交大绯红、青黛绿等）+ 自定义取色、舒适/紧凑密度及字号调节。

## 下载与安装

前往 [GitHub Releases](https://github.com/luo-xingyu/Intelligent-Canvas-Assistant/releases/latest) 下载对应平台安装包：

- **Windows（x64）**：下载 `ZhiKe-Windows-x64-Setup.exe`，双击运行安装向导。
- **Linux（x86-64）**：下载 `ZhiKe-Linux-x86_64.AppImage`，右键打开文件属性，在「权限」里允许作为程序执行，然后双击启动。

## 快速上手

1. **连接 Canvas**：前往 [SJTU Canvas 账户设置](https://oc.sjtu.edu.cn/profile/settings) →「已批准的集成」生成访问令牌，填入知课的 **设置 → Canvas 账号**，点击「测试连接」并「保存并同步」。
2. **配置 AI（可选）**：不配置 AI Key 也可完整使用课程、资料、日历与录屏功能；如需 AI 问答与智能自查，可在 **设置 → AI 模型** 填写校内模型地址（`https://models.sjtu.edu.cn/api/v1`）与 API Key，或在 **外部助手与 MCP** 中接入已登录的 Codex CLI。
3. **开启提醒（可选）**：在 **设置 → 同步与提醒** 中设置同步间隔、DDL 提前提醒时间及后台常驻。

### 把课件存到交大云盘

在 **校园服务 → 交大云盘 → 连接并浏览目录** 登录。第一次使用如果提示缺少组件，点「下载并继续」即可。

例如，想把机器学习的讲义都存进同一个文件夹：

1. 打开目标目录，或点「新建文件夹」创建一个。选择「机器学习」，点「绑定当前目录」。
2. 在课程资料里找到讲义，点「上传到交大云盘 → 选择云盘目录」。知课会直接打开刚才绑定的位置。
3. 核对文件名和路径，点「上传到当前目录」。要换位置，可以从「最近目录」中选一个文件夹，再点「改绑到这里」。

点击文件名可直接预览 PDF、图片、音视频、Word、Excel、PowerPoint 和文本。切到网格视图可以看图片和视频缩略图。勾选多份文件后点「下载所选」，文件会保存到知课的本地下载目录，同名文件不会被覆盖。「上传文件」支持一次选择多个本地文件，单个文件上限 2 GB。Office 和压缩包等需要解析的文件超过 40 MB 时，请下载后打开。

### 继续看上次的录屏

进入 **校园服务 → 课程录屏 → 选择课次与下载**，单独登录录播空间。进入课程后，点课次旁的「播放」即可观看，不用先下载。多机位课程可以在播放器下方切换机位。下次从「最近观看」点「继续」即可回到上次的位置。

课程目录绑定、最近目录和观看进度保存在当前设备上。观看记录来自知课内置的课次播放器，不会同步官网的观看记录。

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

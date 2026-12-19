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

## 用知课做什么

- **上课前**，打开「今天」看近期截止的作业和课程变化。把本学期常看的课置顶，已结课的先归档，随时可以恢复。
- **找资料**，按 `Ctrl + K` 搜课件正文、已保存的字幕和时间点笔记。绑定交大云盘后，还能查对应目录里的文件名。
- **写作业**，对照老师的原文和附件检查草稿。自查不会提交作业，正式提交需要另行确认。
- **准备考试**，在课程里整理复习进度、导出 Markdown，或试算接下来要考多少分。试算不会修改 Canvas 成绩。

## 下载与安装

前往 [GitHub Releases](https://github.com/luo-xingyu/Intelligent-Canvas-Assistant/releases/latest) 下载对应平台安装包：

- **Windows（x64）**：下载 `ZhiKe-Windows-x64-Setup.exe`，双击运行安装向导。
- **Linux（x86-64）**：下载 `ZhiKe-Linux-x86_64.AppImage`，右键打开文件属性，在「权限」里允许作为程序执行，然后双击启动。

主分支包含尚未打包的新版功能，例如自动归档和分栏阅读。要提前使用，请按下方源码运行说明启动。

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

只想保存新讲义？绑定后选择「自动归档新增和更新」，将类型设为「课件」。保持知课运行、云盘已登录，后续同步发现的新讲义和更新版本会自动归档。以前的文件仍可手动上传。

点击文件名可直接预览 PDF、图片、音视频、Word、Excel、PowerPoint 和文本。切到网格视图可以看图片和视频缩略图。勾选多份文件后点「下载所选」，文件会保存到知课的本地下载目录，同名文件不会被覆盖。「上传文件」支持一次选择多个本地文件，单个文件上限 2 GB。Office 和压缩包等需要解析的文件超过 40 MB 时，请下载后打开。

### 边读课件边记笔记

选中 PDF 后按空格预览，打开侧栏，就能对照当前页提问、加书签或写笔记。习惯用 Obsidian 的话，可以把笔记目录选在自己的库里。向模型提问时，相关内容会发送给你配置的模型服务。

### 继续看上次的录屏

进入 **校园服务 → 课程录屏 → 选择课次与下载**，单独登录录播空间。进入课程后，点课次旁的「播放」即可观看，不用先下载。多机位课程可以在播放器下方切换机位。下次从「最近观看」点「继续」即可回到上次的位置。

有字幕的课次可以点字幕跳到对应片段。遇到没听懂的推导，记一条时间点笔记，复习时点它就能回到那一刻。播放进度只保存在本机，不会同步到录播官网。

### 断网或换电脑怎么办

在个人电脑上打开 **设置 → 本机数据 → 断网时打开上次的课程快照**。出门前先联网打开需要的课件，断网后只能阅读已缓存的原件。

换电脑前，在同一页点「导出学习记录」，到新电脑登录后再导入。书签、播放进度、时间点笔记和云盘绑定会一起迁移。Markdown 笔记目录需要单独复制，自动归档也需要重新开启。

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

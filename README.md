<div align="center">
  <img src="static/zhike.svg" width="72" height="72" alt="ZhiKe Logo" />
  <h1>知课 · ZhiKe</h1>
  <p>面向上海交通大学 Canvas 的本地学习与 AI 桌面助手</p>
  <p>
    <a href="https://github.com/luo-xingyu/Intelligent-Canvas-Assistant/releases/latest">
      <img src="https://img.shields.io/github/v/release/luo-xingyu/Intelligent-Canvas-Assistant?label=Release&color=0D9488" alt="Latest Release" />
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

## 功能概览

### 课程、作业与日程
- **学习概览与多账号管理**：集中展示未来 7 天日程、待交作业与最新公告；支持课程置顶与归档、多 Canvas 账号保存与快速切换。
- **作业中心与草稿自查**：保留教师原文排版与附件预览，自动提取格式、命名、篇幅与章节要求；拖入本地草稿即可逐项核对，支持直接向 Canvas 核实提交状态。
- **学习日历**：提供月、周、日程三视图，支持导入 ICS / CSV / XLSX 课表与导出 `.ics`；支持配置定时同步、DDL 提前提醒与后台常驻。

### 资料检索、阅读与笔记
- **跨课检索与 Quick Look**：按 `Ctrl + K` 检索课件正文、字幕、时间点笔记及已绑定的云盘目录；选中文件按空格即可预览 PDF、Office、图片、音视频、代码与压缩包。
- **PDF 边读边问与批注**：支持在 PDF 文字层划词高亮与记批注，点击页码直接跳转原文；可关联本地笔记目录（如 Obsidian），一键将批注追加到对应课程的 Markdown 笔记。
- **学期批量备份与离线包**：按学期或单门课程批量保存已同步文件至本机或交大云盘，或导出包含目录索引（`index.html`）、课件、笔记、公告与作业说明的离线资料包。

### 校园服务（课程录屏 & 交大云盘）
- **课程录屏**：支持在线直接播放、续播与多机位/双机位同屏；内置时间点笔记、AI 章节切分、PDF 课件与录屏页码双向联动、本地 Whisper 音视频转写（上限 128 MB），以及按课次批量下载录像、字幕与截图 PDF。
- **交大云盘**：点击文件名即可预览，按 Esc 回到原目录。将课程绑定到云盘文件夹后，可自动归档新增和更新的课件。支持多文件上传（单文件上限 2 GB）与断点续传。

### 多引擎 AI 助手、考前复习与自动化
- **多模型接入**：统一支持 **OpenAI 兼容 API**（如交大模型服务 `https://models.sjtu.edu.cn/api/v1`）、**本地 Ollama** 与 **本机 Codex CLI**，可保存多套配置并在对话中随时切换。
- **随课问答与技能工作流**：支持 `@ 引用资料` 溯源追问、多会话历史检索、自然语言规划自动化技能（支持导入/导出），以及面向外部客户端的 **MCP** 接入。
- **考前复习与成绩试算**：根据考试日期生成复习安排，支持结合课件、笔记与字幕出题自测、错题间隔重复与 Anki 卡片导出；提供按分组权重的成绩试算与 GPA 推演。

### 离线快照、跨设备同步与外观定制
- **离线与数据迁移**：支持断网查看上次同步的课程快照；可通过交大云盘或本地导出/导入，同步书签、批注、复习卡片与课程笔记。
- **主题与运行环境**：提供浅色 / 深色 / 跟随系统、6 套预设主题色 + 自定义主色、舒适/紧凑密度与字号调节；内置「运行环境」面板统一管理登录浏览器与按需下载的本地模型。

---

## 下载与安装

前往 [GitHub Releases](https://github.com/luo-xingyu/Intelligent-Canvas-Assistant/releases/latest) 下载对应安装包：

- **Windows（x64）**：下载 `ZhiKe-Windows-x64-Setup.exe`，双击运行安装向导。
- **Linux（x86-64）**：下载 `ZhiKe-Linux-x86_64.AppImage`，赋予执行权限后运行：

```bash
chmod +x ZhiKe-Linux-x86_64.AppImage
./ZhiKe-Linux-x86_64.AppImage
```

---

## 快速开始

1. **连接 Canvas**：在 [SJTU Canvas 账户设置](https://oc.sjtu.edu.cn/profile/settings) 的「已批准的集成」中生成访问令牌，填入 **设置 → Canvas 账号**，测试通过后保存并同步。
2. **配置 AI（可选）**：浏览课程和搜索缓存资料不需要 AI 密钥。同步 Canvas、访问云盘及在线播放录屏需要联网并登录；在 **设置 → AI 模型** 中可按需配置：
   - **OpenAI 兼容 API**：填写服务地址（交大为 `https://models.sjtu.edu.cn/api/v1`）、API Key 与模型名（如 `qwen3.8-27b`）。
   - **Ollama**：填写本地服务地址（默认 `http://127.0.0.1:11434`）与模型标签。
   - **Codex CLI**：直接复用本机已登录的 Codex，或通过界面一键安装并登录（仅在需要从外部 Codex 反向查询知课时，才需开启 MCP）。
3. **校园服务与可选本地组件**：首次登录交大云盘或课程录屏时会自动检测本机浏览器，缺失时可一键下载补齐。在 **设置 → 关于与更新 → 运行环境** 中可按需下载以下组件：
   - **Qwen3-Embedding-0.6B**（约 625 MB）：本地语义向量检索
   - **BGE Reranker Base**（约 296 MB）：本地检索结果精排
   - **Whisper Tiny**：本地音视频字幕转写（在录屏页触发）
   - **Codex CLI**：本地命令行模型客户端

---

## 从旧版升级

[查看 5.1 更新日志](CHANGELOG.md)

- **只在电脑上留一份课件**：在「我的课程」打开批量备份，选择「离线同步」，勾选课程并设置每门课的缓存限额。以后同步时只补缺少的版本。关闭后保留已有缓存。需要断网启动时，在设置里开启离线快照。
- **查找 PDF 原文**：在课程资料中按空格或回车打开 PDF，点「目录与搜索」。交大云盘中的 PDF 可点「分页阅读与搜索」，无需单独下载到文件夹。超过 40 MB 时请用原版预览。
- **查看后台进度**：在左下角「任务中心」切换传输队列、课件索引和 AI 与技能。暂停后台 PDF 索引后，继续时会从已处理的页面接着读。
- **按任务选择模型**：在 AI 设置中展开同名选项。默认跟随当前模型。备用模型可留空；启用后，网络异常且尚无回答时，同一份资料可能发送到备用服务。

1. 在旧版「设置」里导出学习记录，保留书签、批注、阅读进度和笔记。再从托盘退出知课，备份整个数据目录。
2. 安装新版后打开原账号。知课会核对并迁移课程记录，原来的 `state.json` 会保留在原处，但不再更新。如需退回旧版，请使用升级前的备份，别让两个版本共用目录。
3. 从 5.0 测试版升级时，请手动安装正式包。以后换电脑时，打开「本地导出包含对话」再导出学习记录，即可一起迁移对话。对话只写入本地备份，不会随学习记录上传云盘。

- **打开课程**：验证账号后先显示已缓存的内容，随后刷新。临近截止时间，请联网核实提交状态。
- **自动备份课件**：在课程云盘绑定目录，打开「归档设置」，选择「自动归档新增和更新」。希望关窗后继续处理，请同时启用后台常驻。云盘登录过期后，在校园服务中重新登录原账号。暂停、重试和取消在「传输队列」中操作。
- **继续下载录屏**：重新登录录播空间，在「传输队列」找到中断的课次，点「继续」。清除已完成记录不会删除下载的文件。
- **搜索课件正文**：知课会在后台为已缓存的 PDF、Word、PowerPoint 和文本文件建立索引（单份不超过 32 MB）。更大的文件在你主动检索时解析。
- **识别扫描件**：默认使用内置 OCR。识别异常时，可在「运行环境」安装独立模型（约 15 MB），也可以随时恢复内置模型。
- **遇到问题**：进入「设置 → 关于与更新 → 运行环境」，先检查连接，再导出诊断信息。报告只包含应用与系统版本、架构和组件状态，不含课程、令牌和本地路径。

---

## 常用快捷键

| 快捷键 | 功能 |
| :--- | :--- |
| `Ctrl + K` / `Cmd + K` | 打开全局命令面板，搜索课程、作业、课件、字幕与笔记 |
| `Space` | 在资料列表中打开 Quick Look 快速预览 |
| `↑` / `↓` | 在 Quick Look 预览中切换上一份 / 下一份文件 |
| `←` / `→` | 在 PDF 快速预览中翻页 |
| `Esc` | 关闭当前预览或弹窗 |

---

## 从源码运行

需要 **Python 3.12** 与 **Node.js 22.18 或更高版本**：

- **Windows**：双击 `start.cmd`（WSL 环境在 Windows 中双击 `start-wsl.cmd`）
- **Linux**：在项目根目录执行 `sh start.sh`

首次启动会自动安装依赖并构建前端。开发调试、测试与打包流程详见 [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md)。

## 致谢

- 校园服务与外部助手设计参考了 [SJTU-Canvas-Helper](https://github.com/Okabe-Rintarou-0/SJTU-Canvas-Helper)，特此致谢。
- 第三方许可：[WebView2](native/windows/LICENSE.txt) · [Lucide](static/LUCIDE-LICENSE.txt) · [KaTeX](static/math/LICENSE)

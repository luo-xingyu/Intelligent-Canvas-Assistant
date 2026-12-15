# 知课（ZhiKe）

知课是面向上海交通大学 Canvas 的学生端本地学习与 AI 助手，把跨课截止日期、作业要求和复习资料放在同一处。

| 浅色 | 深色 |
| :--- | :--- |
| ![学习概览 · 浅色](docs/screenshots/overview-light.png) | ![学习概览 · 深色](docs/screenshots/overview-dark.png) |
| ![课程资料 · 浅色](docs/screenshots/files-light.png) | ![课程资料 · 深色](docs/screenshots/files-dark.png) |
| ![作业中心 · 浅色](docs/screenshots/assignments-light.png) | ![作业中心 · 深色](docs/screenshots/assignments-dark.png) |
| ![外观与主题 · 浅色](docs/screenshots/settings-light.png) | ![外观与主题 · 深色](docs/screenshots/settings-dark.png) |

在「设置 → 外观与主题」切换浅色、深色或跟随系统，也可调整主色、字号和布局密度。按 **Ctrl + K** 搜索课程、作业和资料；选中资料行后按 **空格** 预览，用 **↑ / ↓** 切换文件，按 **Esc** 关闭。

## 核心功能

- **课程与截止日期**：汇总各门课的公告和待交作业，按截止时间安排学习。
- **作业自查**：阅读教师要求和附件，选择草稿检查格式、命名和内容。自查不会提交作业。
- **资料整理**：跨课检索讲义，用 Quick Look 快速预览，批量下载、分类和合并。
- **随课问答**：引用课件和公告，使用校内模型、Codex CLI 或本地检索；将常用步骤保存为技能。
- **录屏与云盘**：按课次选择录像、字幕和课堂截图 PDF，将课程资料上传到交大云盘指定目录。
- **学习规划**：在日历中安排复习，试算目标成绩，按需开启桌面提醒。

## 下载与安装

前往 [GitHub Releases](https://github.com/luo-xingyu/Intelligent-Canvas-Assistant/releases/latest)。以下是下一版统一的安装包名称；已发布版本请按发行页说明选择。

- **Windows**：下载 `ZhiKe-Windows-x64-Setup.exe`，双击安装。
- **Linux**：下载 `ZhiKe-Linux-x86_64.AppImage`，打开下载目录运行：

  ```sh
  chmod +x ZhiKe-Linux-x86_64.AppImage
  ./ZhiKe-Linux-x86_64.AppImage
  ```

Linux 桌面窗口使用系统 GTK 3、WebKit2GTK 和 Python GI。缺少这些组件时会在默认浏览器打开。没有 FUSE 时可运行 `./ZhiKe-Linux-x86_64.AppImage --appimage-extract-and-run`。

在安装包所在目录下载同一版本的 `SHA256SUMS.txt`；Linux 可用 `sha256sum --ignore-missing -c SHA256SUMS.txt`，Windows 可用 `Get-FileHash .\ZhiKe-Windows-x64-Setup.exe` 核对摘要。

## 快速上手

1. **连接 Canvas**：在 Canvas 的「账户 → 设置」创建访问令牌，在知课「设置」中填写并测试连接。
2. **按需配置 AI**：填写校内模型地址、模型名和 API Key，或在「外部助手」检测已登录的 Codex CLI。跳过此步仍可使用本地检索。
3. **同步课程**：点击「同步」，从学习概览打开最近要交的作业。首次访问云盘和录播空间时，按提示登录 jAccount。

## 从源码运行

源码版需要 Node.js 22（含 npm）和 Python 3.12。Windows 双击 `start.cmd`，Linux 运行 `sh start.sh`，WSL 可在 Windows 双击 `start-wsl.cmd`。首次启动自动安装依赖并构建前端。

在「设置 → 外观」选择浅色、深色或跟随系统，调整主题色、字号和布局密度。按 `Ctrl+K` 可直接查找课程、资料或页面。

环境搭建、测试和打包见[开发指南](docs/DEVELOPMENT.md)。

## 致谢与许可

感谢 [SJTU-Canvas-Helper](https://github.com/Okabe-Rintarou-0/SJTU-Canvas-Helper) 提供的校园服务与外部助手设计参考。

第三方许可：[WebView2](native/windows/LICENSE.txt)、[Lucide](static/LUCIDE-LICENSE.txt)、[KaTeX](static/math/LICENSE)。本仓库尚未指定项目整体的开源许可证。

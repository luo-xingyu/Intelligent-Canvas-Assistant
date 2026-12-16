# 知课（ZhiKe）

知课是给上海交大学生用的 Canvas 桌面助手。打开就能看到各门课接下来一周要交什么。复习时，哪怕只记得一个知识点，也可以跨课程搜讲义正文，直接翻到讲过它的那一页。

![学习概览：未来七天的截止时间和待交作业](docs/screenshots/overview-light.png)

## 第一次使用

从 [GitHub Releases](https://github.com/luo-xingyu/Intelligent-Canvas-Assistant/releases/latest) 选择对应系统的安装包。Windows 下载 Setup 安装程序后双击运行。Linux 下载 AppImage 后，在下载目录执行：

```sh
chmod +x ZhiKe-Linux-x86_64.AppImage
./ZhiKe-Linux-x86_64.AppImage
```

如果发布页还没有对应的安装包，可以[从源码启动](#从源码启动)。

第一次打开可以先用演示课程试一试。要查看自己的课程，在 [Canvas 账户设置](https://oc.sjtu.edu.cn/profile/settings) 的「已批准的集成」中新建访问令牌，复制到知课的 **设置 → Canvas 账号**，点击「测试连接」，然后「保存并同步」。令牌只需要填在自己的设备上，不要发给别人。

**不填 AI Key 也能用**：看作业、查资料、设提醒都可以。想让模型结合课程内容回答问题，再到「设置 → AI 模型」填写服务地址、模型名和 API Key。使用交大模型服务时，地址填 `https://models.sjtu.edu.cn/api/v1`。如果已经登录 Codex CLI，也可以在「外部助手与 MCP」检测登录状态，直接在对话里切换到 Codex CLI。

## 平时怎么用

- **找作业**：在「学习概览」点开临近截止的作业，查看老师的原文和附件。把草稿拖进「草稿自查」，对照格式、命名、篇幅等要求逐项检查。自查不会提交作业。
- **找课件**：按 `Ctrl + K` 搜课程、作业或资料。在「课程资料」把「按文件名」换成「搜正文内容」，输入知识点后按回车。选中一行按空格预览，按 ↑ / ↓ 换文件，按 Esc 关闭。
- **准备考试**：勾选几份讲义，点「问 AI」，试着问“这几份课件里，过拟合和正则化有什么关系？”展开引用可以回到原文。点「安排复习」把复习时间和材料一起放进日历。
- **追进度**：在「对话助手」输入“创建技能：查未来三天未交的作业，再查最新公告”。核对步骤后保存，下次在「技能与自动化」里直接运行。
- **看录屏、存资料**：在「校园服务」用 jAccount 登录，按课次选录像、字幕或课件，也可以把课程文件上传到交大云盘的指定目录。

![课程资料：按课程筛选、搜索正文和批量选择文件](docs/screenshots/files-dark.png)

想关掉窗口后继续收到提醒，可以在「设置 → 同步与提醒」开启后台常驻。使用 WSL 时，发行版也要保持运行。浅色、深色、主题色和字号都在「设置 → 外观与主题」里。

## 从源码启动

准备 Python 3.12 和 Node.js 22（含 npm），下载并解压源码。Windows 双击 `start.cmd`，Linux 在项目目录运行 `sh start.sh`，WSL 用户可在 Windows 双击 `start-wsl.cmd`。首次启动会安装依赖并构建界面。

Linux 桌面窗口需要 GTK 3、WebKit2GTK 和 Python GI，缺少组件时会用默认浏览器打开。安装、调试和打包细节见[开发指南](docs/DEVELOPMENT.md)。

## 致谢与许可

感谢 [SJTU-Canvas-Helper](https://github.com/Okabe-Rintarou-0/SJTU-Canvas-Helper) 提供的校园服务与外部助手设计参考。

第三方许可：[WebView2](native/windows/LICENSE.txt)、[Lucide](static/LUCIDE-LICENSE.txt)、[KaTeX](static/math/LICENSE)。本仓库尚未指定项目整体的开源许可证。

# 知课 · Canvas 助手

双击 `start.cmd`，浏览器打开 http://127.0.0.1:5178 。保持终端开启，按 Ctrl+C 退出。在当前机器上使用已有的 WSL 环境；新 Windows 目录需先装 Python 3.11–3.13 和 py 启动器。

**真实课程**：点击作业右侧“提取说明和附件要求”，选入本机文件自查；关闭真实提交时仅能预览和取消。点击公告的“设置待办”提取事件，缺字段时手工补齐。首次搜索建议先筛选课程，程序按文件逐个建立本地索引。

**对话检索**：输入“哪些课件讲过梯度下降”，优先匹配文件名和已索引正文。若仍有资料未解析，可点击“检索其余 N 份资料”，逐份建立索引后做完整检索。停止等待会中止前端等待并停止安排后续文件，已发出的单次模型请求或当前文件解析仍可能在服务端完成。失败可以直接重试。

**演示模式体验**：选择 Survey 调研报告，下载“缺少章节”样例再选入自查，对照“完整版本”。在通知中设置待办，然后模拟更新，检查地点和评分。资料库搜索“过拟合与正则化”，勾选两份同名讲义，调整顺序后合并。在对话里先问“未来三天未提交的作业”，再问“检查其中第二项”。

## 本机配置

复制 .env.example 为 .env（本机已建），修改后重启。API_KEY 留空使用有限本地规则，不会调用模型。API_BASE_URL 已设为 https://models.sjtu.edu.cn/api/v1 。MODEL 选 deepseek-chat（默认）、deepseek-reasoner、qwen 或 qwen3.8-27b，按 OpenAI 兼容 chat/completions 请求。一次只用一个模型。

MODE=demo 使用动态三门课，模拟提交；切换模型后重启并同步。MODE=live 需核对 CANVAS_URL 为学校 Canvas 根地址，另填个人 CANVAS_TOKEN，首次访问会读取当前学生的活跃课程及课程文件。仅在获授权测试课程中、核实允许提交后才设 ALLOW_SUBMIT=true。此开关适用于当前账号所有可上传作业。只支持单文件 online_upload。确认前核对课程、文件版本和时间；网络中断后先到平台核实，不要盲目重新提交。待办在本机保存，不写 Canvas 日历。

配置模型后，真实课程同步只读取资源清单和平台字段。提取要求或设置待办时按需发送相应说明、附件文本、公告与时间；自查按要求发送草稿文字；检索发送查询及最多 24 个候选片段；摘要发送选中文档文本；对话发送问题和上下文标题。只用获准发送的材料。单用户回环 Web 服务，不对外开放；本机 data/ 含课程文本、草稿、平台下载链接与回执，不要共享。按同步按钮刷新课程。切换用户按站点、用户 ID 分开缓存。

## 资料与限制

文本 PDF 按页，纯图片 PDF、PNG 和 JPEG 用 RapidOCR，Word 按标题和段落，PPTX 按幻灯片，另支持 UTF-8 TXT、MD、CSV。未知周次显示 0，周次从文件名推断；作业附件来自说明中可关联的 Canvas 文件。图文混排不会单独识别图片。页数核对适用 PDF 数字上限，参考文献需有单独标题行。合并保留 PDF 页面，其他格式按提取文字排版；ZIP 内含原文件、目录及所选输出。目录指 ZIP 内子目录，实际保存位置由浏览器决定。长文超出模型上下文时需缩小材料范围。模型结果请核对证据，尤其是文件命名正则和截止时间。

## 开发与复测

在项目目录执行（WSL）：

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python app.py
# 另开终端
.venv/bin/python -m pytest -q --junitxml=data/results.xml
```

浏览器测试：启动 `python smoke_server.py`，再在装有 Playwright 和 Chromium 的环境运行 `python browser_smoke.py`。测试服务在 5181 端口使用临时目录和本地规则。详见 TESTING.md。

页面 static/ → app.py 本机接口 → service.py 同步、缓存、确认和执行；canvas.py 平台适配；documents.py 解析与导出；intelligence.py 模型/规则；skills.py 意图和上下文。MCP 客户端可使用项目 Python 运行 connector.py（stdio），先启动页面服务。query(question,context) 返回来源和 ID，prepare(op,ids,params) 返回预览及浏览器确认地址，不开放自动确认工具。

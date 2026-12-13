# FolioSieve 离线文档检查

[English](README.md) · [下载单文件版](https://github.com/xiongxiong1302-wq/foliosieve/releases/latest/download/FolioSieve.html) · [17 项检查说明（英文）](docs/checks.md)

发出工作簿前，确认隐藏的成本表是否仍在文件里。分享演示文稿前，检查备注里有没有内部发言提纲。FolioSieve 在本机读取 Office 文件，提示需要复核的位置，并提供中文处理建议。

![示例演示文稿的检查结果，显示第 1 张幻灯片有演讲者备注](docs/review-zh.png)

## 先用示例试一下

1. 从[发布页](https://github.com/xiongxiong1302-wq/foliosieve/releases/latest)下载 **FolioSieve.html**，用新版桌面浏览器打开。已用 Chrome 测试。无需安装软件或启动服务器。
2. 点击右上角的 **中文**，再点 **用 3 个示例文件体验**。示例工作簿的第二个工作表处于深度隐藏状态，第一个工作表隐藏了第 3 行和 C 列。演示文稿的第 1 张有备注，第 2 张被隐藏。
3. 点击 **重新检查**，拖入自己的文件。展开检查项查看处理建议，按需导出文本或 JSON 报告。

## 检查范围

| 文件 | 主要检查项 |
| --- | --- |
| Word（DOCX、DOCM） | 批注、修订记录、直接设置的隐藏文字标记 |
| Excel（XLSX、XLSM） | 隐藏和深度隐藏的工作表、隐藏行列、隐藏的定义名称、批注 |
| PowerPoint（PPTX、PPTM） | 演讲者备注、隐藏幻灯片、批注 |
| 通用 | 作者与单位信息、自定义属性、嵌入对象、外部引用、网页与邮件链接、自定义 XML、VBA 项目 |

**建议复核**表示分享前值得检查。**一般提示**包括常见网页链接等信息。**未发现匹配项**仅适用于已执行的检查。**未完成**表示本次检查失败。

浏览器每批最多检查 10 个文件，每个文件最大 32 MiB，单个文件的检查时限为 30 秒。旧版和加密格式不受支持。工具只读，不修改原件，不联网，不打开外部链接，也不运行宏。文件名和部分位置会出现在当前页面。导出的报告按顺序编号，省略文件名、文档原文、姓名、链接目标和具体位置，仍保留文件类型、状态和数量。

请另外检查正文、图片和嵌入文件的内容。建议在副本中处理后再检查一次。仅凭检查结果无法判断文件是否可以对外发送。

## 命令行和开发

下载 [foliosieve.cjs](https://github.com/xiongxiong1302-wq/foliosieve/releases/latest/download/foliosieve.cjs)，使用 Node.js 20 或更新版本运行。

```sh
node foliosieve.cjs --json --fail-on never draft.docx slides.pptx
```

默认 `review` 在发现建议复核项时返回 1。`any` 将一般提示也计入，`never` 仅记录发现。参数错误或任一文件未完成检查时返回 2，其余情况返回 0。终端历史记录和持续集成日志可能保留命令中的文件名。

从源码构建并测试可运行以下命令。浏览器测试需要本机安装 Chrome，或用 `CHROME_PATH` 指定 Chromium 路径。

```sh
npm ci --ignore-scripts
npm run check
npm run test:browser
node dist/foliosieve.cjs --fail-on never samples/Workshop-plan.xlsx
```

欢迎用虚构数据提供[可复现的例子](CONTRIBUTING.md)。请勿上传真实工作文件或含个人信息的截图。

本项目采用 [MIT 许可](LICENSE)，随附[第三方许可声明](THIRD_PARTY_NOTICES.txt)。

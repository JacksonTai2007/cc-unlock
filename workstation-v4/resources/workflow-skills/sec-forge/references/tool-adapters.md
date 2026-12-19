# 本地工具与证据适配

本页吸收 Seep 的工具适配、输出分层与现场诊断经验。sec-forge 仍是唯一任务入口；不再加载第二套总控或改变用户提示词。已有工具可用就直接使用，以下不是每次必跑的检查清单。

## 按需复用工具

| 已有能力 | 适用输入 | 路由 |
| --- | --- | --- |
| radare2 / rabin2 | 本地二进制信息、字符串、函数和交叉引用 | `supplements/radare2/SKILL.md` |
| JADX / Apktool | Android 字节码视图、资源及 smali | `android-reverse/SKILL.md` |
| IDA / Ghidra / Binary Ninja | 函数、类型、调用关系 | 对应 `supplements/*/SKILL.md` |
| 宿主暴露的 MCP | 宿主文档实际列出的操作 | 先读该接口定义，不猜工具名或参数 |

不捆绑第二份工具运行时，不自动安装依赖。文件存在、PATH 可发现、程序可运行、MCP 已连接、客户端已加载是不同状态。需要确认具体能力时才探测对应项：

```powershell
python scripts/evidence.py status radare2 jadx
```

该命令仅查 PATH，不启动工具或样本，不表示版本兼容或 MCP 握手成功。分析工具仍由原有平台技能调用。

## 长输出先定位，再按需展开

- 先取与本轮问题相关的摘要/函数/命中位置；反编译全文、字符串全表、完整 xref 不默认灌入上下文。
- 工具已产生的文本或 JSON 数组可直接分页。保留原输出的索引、来源、命中总数与下一页位置，未显示不等于不存在。
- 需要全文时读取命中范围，不因分页重复运行分析。截断会显式标为 `truncated`，可针对该条增加 `--item-chars`。

```powershell
python scripts/evidence.py page "C:\分析结果\strings.txt" --contains config --limit 20
python scripts/evidence.py page "C:\分析结果\functions.json" --format json --offset 20 --limit 20
python scripts/evidence.py search "pclntab" --root supplements/go-rust-reverse --limit 10
```

命令在技能根目录执行。Python 3.9+，仅用标准库；工具路径和输入路径均不硬编码。`page` 的索引从 0 开始，`search` 的源文件行号从 1 开始。编码默认为 UTF-8（允许 BOM），其他编码需明确指定；解码失败会报错，不静默丢字节。

## 只处理实际故障

- 中文路径失败时先核对真实 argv、工具错误与编码。用参数数组和完整路径；只有确定工具不支持原路径，且任务允许时，才建立明确的临时副本。不默认改名原件或静默切换输入。
- 保留工具退出状态及 stderr；有 stdout 也不能把非零退出伪装成成功。超时与仍运行分开，复用现有句柄，不循环重启。
- 界面问题按需要核对实际控件值/行数与截图；标准 Win32 控件、WebView 和自绘界面分别处理，不能把某次 LF/CRLF 现象推为所有程序规律。
- 无需每轮生成报告、计算哈希、扫描整机或跑全部工具。达到当前交付判据就停止。

## 合并范围

保留 sec-forge 的三平台路由、专项库、证据规范与有界恢复；加入工具状态区分、长输出分页、本地知识检索和路径/编码诊断。旧独立控制器、重复安装器、自动重试拒绝请求、提示词替换模板与无关载荷不进入默认包。未提供新的 MCP 服务或自动分析执行器。

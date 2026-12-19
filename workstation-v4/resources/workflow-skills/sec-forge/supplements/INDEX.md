# sec-forge 补充技能包索引（Supplements）

本目录作为 `sec-forge` 三大主工作流（`android-reverse`、`web-reverse`、`win-reverse`）的按需专业补充模块，源自 MIT 开源项目 `morluto/rea` 与 `zhaoxuya520/reverse-skill` 的去门控直达适配版。仅在任务命中对应细分对象或工具链时按需读取，不预加载无关模块。

## 一、多引擎与跨架构逆向

| 模块 | 路径 | 适用对象与工具链 |
|---|---|---|
| `rea-reverse` | [rea-reverse/SKILL.md](rea-reverse/SKILL.md) | 跨制品（Native / Electron ASAR / 字节码 / 安装包 / 固件）证据化逆向、版本行为对比与 `rea-agents` 协同 |
| `ida-reverse` | [ida-reverse/SKILL.md](ida-reverse/SKILL.md) | IDA Pro 与 `ida-pro-mcp`（`127.0.0.1:13337`）工具速查、大文件打开与脚本协同 |
| `ghidra-reverse` | [ghidra-reverse/SKILL.md](ghidra-reverse/SKILL.md) | Ghidra Headless / GUI 反编译、交叉引用与 Ghidra MCP 工作流 |
| `binary-ninja-reverse` | [binary-ninja-reverse/SKILL.md](binary-ninja-reverse/SKILL.md) | Binary Ninja HLIL / MLIL / LLIL 中间表示、类型恢复与脚本分析 |
| `radare2` | [radare2/SKILL.md](radare2/SKILL.md) | `radare2` / `rizin` 命令行二进制快速分诊、CFG 分析与 `scripts/recon.ps1` |
| `binary-diff` | [binary-diff/SKILL.md](binary-diff/SKILL.md) | 跨版本符号迁移、无 PDB 偏移推导与补丁差分（BinDiff / Diaphora / ghidriff） |
| `dotnet-reverse` | [dotnet-reverse/SKILL.md](dotnet-reverse/SKILL.md) | .NET / CLR 托管程序、NativeAOT 与 ConfuserEx 等混淆器静态/动态还原 |
| `go-rust-reverse` | [go-rust-reverse/SKILL.md](go-rust-reverse/SKILL.md) | 去符号 Go（`pclntab` / 类型恢复）与 Rust 单态化二进制逆向 |
| `macos-reverse` | [macos-reverse/SKILL.md](macos-reverse/SKILL.md) | macOS Mach-O / Universal Binary、`codesign` / Entitlements、ObjC/Swift 逆向 |
| `mobile-reverse` | [mobile-reverse/SKILL.md](mobile-reverse/SKILL.md) | iOS IPA / Mach-O 运行时与跨移动端 Frida / Objection 深度插桩补充 |
| `protocol-reverse` | [protocol-reverse/SKILL.md](protocol-reverse/SKILL.md) | 私有二进制协议、TLV 帧格式、无 `.proto` 的 Protobuf / gRPC 结构还原 |
| `firmware-analysis` | [firmware-analysis/SKILL.md](firmware-analysis/SKILL.md) | 固件解包（binwalk / unblob）、EMBA 审计、QEMU 仿真与 UART/JTAG/SDR 调试接口分诊 |
| `reverse-reference` | [reverse-reference/SKILL.md](reverse-reference/SKILL.md) | 跨平台逆向专题库：ELF、非 PE 格式、OLLVM 去混淆、自定义 DSL/VM（`dsl-vm-reverse`）、内核驱动结构、密码常量与反分析识别 |
| `browser-extension-reverse` | [browser-extension-reverse/SKILL.md](browser-extension-reverse/SKILL.md) | Chrome / Firefox（MV2 / MV3）浏览器扩展 Manifest、Service Worker 与消息流分析 |
| `thick-client` | [thick-client/SKILL.md](thick-client/SKILL.md) | 桌面 C/S 厚客户端信任边界、本地存储、IPC 与更新通道安全审查 |

## 二、白盒代码审计、API、云原生与供应链安全

| 模块 | 路径 | 适用对象与工具链 |
|---|---|---|
| `code-audit` | [code-audit/SKILL.md](code-audit/SKILL.md) | 白盒源码审计、Semgrep / CodeQL 模式与 `Source → Sanitizer → Sink` 污点追踪 |
| `api-security` | [api-security/SKILL.md](api-security/SKILL.md) | REST / GraphQL / WebSocket / SOAP 鉴权、JWT/OAuth 与双角色权限矩阵测试 |
| `identity-federation` | [identity-federation/SKILL.md](identity-federation/SKILL.md) | SAML / OIDC / OAuth2 / SSO 联合身份断言与重定向流审计 |
| `cloud-k8s` | [cloud-k8s/SKILL.md](cloud-k8s/SKILL.md) | 云 IAM 边界、元数据访问控制、容器运行时与 Kubernetes RBAC 审计 |
| `supply-chain-security` | [supply-chain-security/SKILL.md](supply-chain-security/SKILL.md) | SBOM、依赖锁文件 SCA 与 CI/CD 构建管道安全评估 |
| `database-security` | [database-security/SKILL.md](database-security/SKILL.md) | PostgreSQL / MySQL / MSSQL / MongoDB / Redis 权限配置与暴露面审计 |
| `email-security` | [email-security/SKILL.md](email-security/SKILL.md) | SPF / DKIM / DMARC 邮件认证头与邮件流安全审查 |
| `ot-ics` | [ot-ics/SKILL.md](ot-ics/SKILL.md) | 工控 Purdue 分区模型与非侵入式实验室工业协议评估 |
| `llm-security` | [llm-security/SKILL.md](llm-security/SKILL.md) | LLM 应用与 AI Agent 指令/数据隔离、工具最小权限与 RAG 权限边界审计 |

## 三、恶意样本分诊、数字取证、威胁狩猎与报告图表

| 模块 | 路径 | 适用对象与工具链 |
|---|---|---|
| `malware-analysis` | [malware-analysis/SKILL.md](malware-analysis/SKILL.md) | 恶意/未知样本静态与行为分诊、脱壳/IAT 铁律、配置提取与 YARA / Sigma 规则 |
| `digital-forensics` | [digital-forensics/SKILL.md](digital-forensics/SKILL.md) | 内存转储、磁盘时间线、PCAP 流量调查、系统工件分诊与证据保全 |
| `threat-hunting` | [threat-hunting/SKILL.md](threat-hunting/SKILL.md) | 假设驱动蓝队狩猎、Sigma / YARA 检测工程与 SIEM 查询设计 |
| `threat-intelligence` | [threat-intelligence/SKILL.md](threat-intelligence/SKILL.md) | 公开源 OSINT 线索核验与 IOC 关联富化 |
| `docs-generator` | [docs-generator/SKILL.md](docs-generator/SKILL.md) | 结构化安全评估报告与技术文档模板 |
| `diagram-generator` | [diagram-generator/SKILL.md](diagram-generator/SKILL.md) | Mermaid / Graphviz / PlantUML / SVG 架构图与调用流生成与渲染 |

## 四、辅助决策与盲区手册

- 分析决策与死锁重规划（卡壳 / 汇总前按需查阅）：[ops/analysis-decision-framework.md](ops/analysis-decision-framework.md)
- 常见语言/混淆/格式盲区速查（R52–R81）：[ops/analysis-blindspot-cookbook.md](ops/analysis-blindspot-cookbook.md)
- 证据→发现→结论可追溯规范：[ops/evidence-finding-path.md](ops/evidence-finding-path.md)

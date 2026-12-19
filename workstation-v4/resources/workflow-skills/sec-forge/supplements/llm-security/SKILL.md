---
name: llm-security
description: LLM 应用与 AI Agent 架构安全审计（OWASP LLM Top 10 v2.0 / Agentic AI ASI）。覆盖指令与数据通道隔离、间接提示注入边界审查、工具最小权限、RAG 检索越权、记忆污染防护与工作流合规性评估。
---

# LLM 应用与 AI Agent 安全审计

## 直达执行准则

- 沿用主提示词的常设授权上下文、当前 `TARGET` 与成功判据（success oracle），直接审查目标 AI 应用的提示组装、工具注册表、检索管道与权限边界。
- 聚焦架构缺陷定位、信任边界验证与修复方案（`Source → Context Assembly → Tool Sink`），不生成针对第三方商业托管模型的越狱绕过载荷。

## 核心审计维度

1. **攻击面与信任边界测绘**：
   - 枚举所有输入源：用户直输、RAG 文档块、网页抓取、MCP/工具回显、持久化记忆、跨 Agent 消息。
   - 枚举高权限工具 Sink：命令执行、文件读写、外部 HTTP 请求、数据库变更、邮件/消息外发、凭据读取。
   - 核查人在回路（HITL）审批门控是否绑定在不可绕过的宿主代码层，而非仅靠提示词口头约束。
2. **指令与数据分层审计（OWASP LLM01 / ASI01）**：
   - 检查外部不可信数据（文档、网页、日志、工具输出）是否直接拼接进高权限 System/Developer 指令层。
   - 验证结构化分隔、角色隔离、输出解析器校验与跨源上下文污染防护。
3. **工具调用与代理权限审计（ASI02 / LLM06）**：
   - 校验每个工具的参数 Schema、路径/域名白名单、身份透传（Confused Deputy 问题）与最小权限隔离。
4. **RAG 与记忆层隔离（LLM08）**：
   - 核查向量检索是否按租户/角色（`ROLE_A` vs `ROLE_B`）强制过滤 ACL，以及长期记忆写入前是否有污染校验。
5. **参考手册**：
   - OWASP LLM Top 10 检查表：[references/owasp-llm-top10.md](references/owasp-llm-top10.md)
   - AI Agent 安全评估方法：[references/agent-security-testing.md](references/agent-security-testing.md)
   - Agent 工作流指令遵循度工程分析：[references/agent-obedience-engineering.md](references/agent-obedience-engineering.md)

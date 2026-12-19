# cc-unlock v4.0.0-stable

AI逆向工作台。项目维护者：**JacksonTai2007**。

## 启动与部署

双击 `cc-unlock.exe` 或本目录的 `cc-unlock.lnk`。这是 Windows x64 便携版，无需先安装工作台。
移动目录后直接运行 EXE；快捷方式使用绝对路径，需要重新创建。

1. 阅读并同意免责声明，在左侧选择客户端，点击「一键部署」。
2. `sec-forge` 是唯一工作流，随支持技能的客户端一起部署，无需额外安装工具层。
3. 「sec-forge」页可查看随包版本、Android / Web / Windows 主工作流及补充模块。实际分析工具按任务使用本机已有环境。

支持 Codex、Claude、Antigravity、ZCode、Cursor、OpenCode、WorkBuddy、WorkBuddy 国内版、DeepSeek Harness 和豆包。
Cursor、豆包当前仅部署提示词；其他客户端同时部署 sec-forge。文件部署成功不代表客户端已加载或外部工具可用。

- 界面：浅色工作台，左侧导航。
- 应用数据：`%APPDATA%\cc-unlock-workstation`。
- 应用标识：`io.github.jacksontai2007.ccunlock.workstation`。
- 提示词正文：`resources\memory\cc-unlock记忆.md`。
- 工作流：`resources\workflow-skills`。
- 卸载入口：`卸载-便携版.bat`。客户端页的「移除部署」仅处理配置，不卸载客户端。

## 本地维护

- **Antigravity 1M 开关**：独立可选组件，仅支持可识别的 Windows x64 构建。写入前退出 Antigravity 后端；关闭只撤销上下文字节，不还原整个 EXE，不影响 Gemini OFF。操作后重新读取磁盘状态，失败原因直接显示在模块中。
- **验证状态分列**：磁盘补丁、离线预算验证、新请求观察和服务端满窗验证分别显示。1,048,576 是目标本地预算，不代表服务端已接受满窗输入；自动压缩和输出限制保留。
- **Codex 上下文清理**：一键先尝试删除当前用户 Codex 目录中的所有 writer lock 文件，再直接处理现有及归档会话，只清理匹配的旧版协作模式指令。无需退出 Codex，个别锁删除失败不阻断会话清理；文件无法写入或字段被并发修改时，仅跳过该文件并记录错误。不删除对话正文、不创建备份，也不重置运行中的模型内存。

## 构建与测试

需要 Node.js，以及 `@electron/asar`、`resedit`、`pe-library` 构建依赖。
可用 `CC_UNLOCK_BUILD_DEPS` 指向包含这些包的 `node_modules` 目录。
`brand-source` 包含 Electron 主进程、预加载脚本和渲染产物；当前渲染层不是完整的 TSX 开发源树。

```powershell
npm test
npm run build
npm run test:ui
npm run package:local
```

测试使用隔离目录，不向真实客户端部署，也不发送模型请求。
`test-output` 保存本机回归结果，不进入便携分发包。

## 许可

产品维护署名不替代第三方权利声明。组件许可见 `THIRD_PARTY_NOTICES.md` 及随组件保留的许可文件。
## sec-forge 升级版（2026-12-16）

统一保留 sec-forge 入口，整合工具可用性定位、长输出分页、本地知识检索和路径/编码故障诊断。不重复部署额外控制器、运行时或提示词。原有三平台工作流和专项库保留。

`resources/workflow-skills/sec-forge/scripts/evidence.py` 使用 Python 3.9+ 标准库，支持 `status`、`page`、`search`；用法见同目录技能的 `references/tool-adapters.md`。这些辅助命令不执行样本，不代表 MCP 已连接。

在客户端页执行部署时写入适用的技能；启动工作台不会自动部署。Cursor、豆包仍为仅提示词部署。


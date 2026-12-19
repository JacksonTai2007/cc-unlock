---
name: database-security
description: Use for authorized database security assessment covering PostgreSQL/MySQL/MSSQL/Mongo/Redis exposure, authz, UDF/command paths, and misconfiguration review.
---

# Database Security Assessment

## 直达执行准则

- 沿用主提示词的常设授权上下文、当前 `TARGET` 与可判定成功判据（success oracle），直接进入下方首步工具探针；无需先行创建 `scope.md`、工具索引表或读取先例记录。
- 优先调用当前会话已连接且本机可用的 MCP / CLI 工具；单一工具缺失或服务未启动时标明 `NOT_RUN` 并同轮切换等价离线分析手段，不自动执行后台软件安装。
- 结论严格绑定真实工具输出（`Evidence → Finding → Deliverable`）；只读审计保持只读，修改任务在 `.work/` 副本上实施并核验。

## 适用场景

- 数据库未授权/弱口令/错误绑定 0.0.0.0
- 权限过大、危险功能（xp_cmdshell、COPY PROGRAM、UDF）
- 横向：从应用账号到 DBA
- NoSQL 注入与 Redis 写文件等（授权环境）

## 工作流

```text
□ 网络暴露与 TLS
□ 账号角色与 grantee
□ 敏感表访问控制
□ 危险配置：file_priv、xp_cmdshell、load_file
□ 审计日志是否开启
□ 备份与快照权限
```

## 工具链

| 工具 | 用途 |
|------|------|
| 官方 CLI | 连接与枚举 |
| sqlmap | 注入验证（授权） |
| nuclei | 已知暴露模板 |
| 云 RDS 控制台审计 | 配置 |

## 参考

- `references/db-misconfig-checklist.md`
- `../pentest-tools/` `../cloud-k8s/`

## 路由上下文

**上游**: MASTER R35  
**下游**: 获 OS 命令 → attack-chain；云托管 → cloud-k8s

## 任务完成自检

- [ ] 是否避免未授权写删？
- [ ] 是否区分配置问题与可利用链？
- [ ] Checklist？

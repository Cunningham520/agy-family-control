# 05 — `v0.1.0` 全量生产构建、无依赖独立安装与端到端联调独立终审报告

> 历史资料。本文保留当时的设计、版本和验收结果。当前操作、故障处理及下载入口请查阅[维护中的文档](../docs/README.md)。

- **项目名称**：`agy-family-control`（Windows 原生零知识 Antigravity 家庭与小团队配额协同、0-Token 预算熔断护栏与合规账号管理插件）
- **被审版本**：`v0.1.0` 全栈生产代码库（`packages/core`、`packages/hooks`、`packages/mcp-app`、`packages/cf-hub`、`sidecars/monitor`、`skills/family-control`、`install.ps1`、`uninstall.ps1`、`scripts/*`）
- **审计角色**：独立技术、安全与开源质量保证审计员（`verifier` · Independent Technical, Security & Open-Source QA Auditor）
- **实测宿主环境**：Windows 11 x64 · Node.js `v24.22.3`（内置 `node:sqlite` + WebCrypto `crypto.subtle`）· `pnpm` Workspace · Antigravity CLI `agy.exe`（`--strict` 校验器）
- **前置设计终审基线**：[04-independent-verification-report.md](./04-independent-verification-report.md)
- **终审裁决**：**PASS（100% 通过 · 4 项跨包协议与文档偏差已闭环修复 · 0 遗留缺陷 · 准予 `v0.1.0` 发布与开源交付）**

---

## 1. 终审范围与六大强制门禁总览

本次第二阶段（Wave 3）独立终审在**不信任任何单包 Mock 单元测试自证**的前提下，对 `agy-family-control` 全量生产代码、构建产物、独立安装目录、真实跨包网络字节流、Windows 11 本机运行态 Language Server 只读探针以及开源脱敏合规性执行了端到端实测：

| 门禁编号 | 强制审计维度 | 验证方法与核心指标 | 初审结果 | 修复后复审裁决 |
| :---: | :--- | :--- | :---: | :---: |
| **G-01** | **零 `node_modules` 独立安装隔离实测** | 执行 `install.ps1 -TargetDir %TEMP%\...` 拷贝至无任何祖先 `node_modules` 的隔离目录；运行 `agy.exe plugin validate --strict`、5 类 Hook 子进程冷启动、`sync-detached.mjs`、`dist/mcp-app/server.mjs` 真实 `FamilyControlRuntime` 实例化与 13 工具 stdio JSON-RPC 往返，最后执行 `uninstall.ps1 -PurgeData` | 16/16 通过（另发现 `FallbackLocalRuntimeAdapter` 备用路径常量不一致） | **PASS (`16/16`)** |
| **G-02** | **`core <-> cf-hub` 真实跨包字节级联调** | 在同一进程内将 `packages/core` 的 `FamilyControlRuntime` 直连 `packages/cf-hub` 的 `worker.fetch` + `FamilyHubDO`（内存 SQLite + `migrations/0001_init.sql` D1），跑通 Bootstrap -> 15m 绑定码 -> 注册 -> E2EE/标准双模式 Pulse -> `Untouched` 空重置桶 -> 租约续期 -> `alarm()` D1 刷盘 -> 临时提额申请/审批 -> 休眠 WS 握手 -> 面板 E2EE 解密 -> 一键密码学抹除 | **检出 3 项跨包协议不兼容**（`404` 缺路由、`400` 可空/续期 Schema、WS 子协议鉴权） | **PASS (`100%` 8 步全通)** |
| **G-03** | **Windows 11 本机 LS 零 CDP 只读冒烟实测** | 在 `%TEMP%` 临时隔离目录（`finally` 物理销毁，零 PII 落盘）直连本机运行态 Antigravity Language Server Connect HTTP+JSON 接口，实测发现耗时、配额读取耗时、盲化身份零明文邮箱留存与 `/swarm` 会话树只读拓扑 | 4/4 通过（配额直连 `8.84 ms < 15 ms`） | **PASS (`4/4` · 0 PII)** |
| **G-04** | **`README.md` `v0.1.0` 生产态对齐与文档审计** | 核查 [README.md](../README.md) 是否已移除第一阶段“尚未写入业务生产代码”占位表述，补齐 `v0.1.0` 模块表、构建/测试/安装/自托管命令及 `audit/04`、`audit/05` 索引链接，校验全仓 Markdown 相对链接与 Mermaid 语法 | 检出 `README.md` 仍停留在第一阶段表述 | **PASS (`0` 死链 · `0` 语法错误)** |
| **G-05** | **全仓构建、类型检查、测试矩阵与开源清洁度** | 串行跑通 `pnpm build`、`pnpm typecheck`、`pnpm test`（全量 34 项单测与集成测试）、`node ./scripts/check-oss-clean.mjs --allow-owner-runbook`、`agy.exe plugin validate . --strict`，并扫描残留 `.db`/临时文件与相邻工作区零误改 | 初审 33/33 通过；补齐跨包回归测试后 34/34 通过 | **PASS (`34/34` · `0` 告警)** |
| **G-06** | **独立终审报告签发与自身脱敏自检** | 出具本报告并再次运行 `check-oss-clean.mjs` 验证新增报告本身零本机用户名、零私有域名泄漏、零邮箱/密钥残留 | — | **PASS** |

---

## 2. G-01：无 `node_modules` 独立安装态（Standalone Bundle）隔离实测

为防止插件仅在 Monorepo 开发目录（依赖根目录 `node_modules` 软链）下可用而在真实用户机器 `%USERPROFILE%\.gemini\config\plugins\agy-family-control\` 下崩溃，审计脚本调用 [install.ps1](../install.ps1) 将生产产物安装至 `%TEMP%` 下的随机隔离目录，并逐级向上递归确认**零祖先 `node_modules/@agy-family-control` 目录存在**。

### 2.1 自包含构建产物体积与打包完整性

| 生产产物路径 | 实测体积 | 打包策略与外部依赖边界 | 实测结论 |
| :--- | :---: | :--- | :---: |
| `dist/hooks/hook-runner.mjs` | `46.7 KiB` | 单文件 ESM，仅依赖 `node:*` 标准内置模块，零第三方运行时依赖 | **PASS** |
| `dist/hooks/sync-detached.mjs` | `337.5 KiB` | 单文件 ESM，**完整内联打包 `@agy-family-control/core` + `zod`**，脱离 Monorepo 独立执行双轨扫描与 `Ed25519` 云同步 | **PASS** |
| `dist/mcp-app/app.html` | `378.4 KiB` | `< 10 MiB`（仅占上限 `3.7%`），单文件内联 CSS/JS，**0 外部 CDN / Google Fonts / 远程脚本引用** | **PASS** |
| `dist/mcp-app/server.mjs` | `1,310.7 KiB` | 单文件 ESM，**静态内联 `FamilyControlRuntime`、`@modelcontextprotocol/sdk`、`@modelcontextprotocol/ext-apps`、`zod`** | **PASS** |

### 2.2 独立目录官方严格校验、5 大 Hook 冷启动耗时与 MCP stdio 实测

1. **官方 CLI 严格清单校验**：
   - 在 `%TEMP%` 独立安装目录执行 `%LOCALAPPDATA%\agy\bin\agy.exe plugin validate <isolated_dir> --strict`，退出码 `0`：
   - 输出：`skills 1 · agents 0 · rules 0 · hooks 1 · mcpServers 1 · sidecars 1 -> ✔ Validation passed`（`0 errors, 0 warnings`）。
2. **Lifecycle Hooks 真实子进程冷启动延迟（含 Windows Node.js 进程创建开销）**：
   - `SessionStart`：`56.8 ms`（`exit 0`，合法 `{}` ProtoJSON）
   - `PreInvocation`：`47.8 ms`（`exit 0`，合法 `{}` ProtoJSON）
   - `PreToolUse`：`49.2 ms`（`exit 0`，合法 `{}` ProtoJSON）
   - `PostInvocation`：`50.5 ms`（`exit 0`，合法 `{}` ProtoJSON）
   - `Stop`：`49.0 ms`（`exit 0`，合法 `{}` ProtoJSON）
   - **裁决**：全部 5 个生命周期事件在独立安装态下的真实子进程冷启动耗时均稳定在 **`47.8 ms ~ 56.8 ms`**，远低于 `< 100 ms` 审计红线及 `< 150 ms` Fail-Open 硬超时阈值。
3. **后台脱离同步器（`sync-detached.mjs`）独立运行核验**：
   - 在隔离目录直接调用 `runDetachedSync()`，返回 `delegatedToCore: true, status: "core_sync_completed"`，并在隔离 `PLUGIN_DATA` 目录成功初始化 `local-state.db` SQLite WAL 状态库，证明并未退化为空壳桩代码。
4. **MCP Server（`dist/mcp-app/server.mjs`）运行时引擎绑定与 stdio 协议往返核验**：
   - 从 `%TEMP%` 隔离目录动态加载 `server.mjs` 并调用 `createFamilyControlMcpServer()`，实测 `srv.runtime.constructor.name === "FamilyControlRuntime"`（100% 绑定完整核心引擎，**未退化**为 `FallbackLocalRuntimeAdapter`）。
   - 通过真实子进程 `stdin/stdout` 管道发送 `initialize` -> `notifications/initialized` -> `tools/list` -> `tools/call (quota_status)`，成功返回全部 **13 个** 命名空间安全（全长 `<= 46` 字符）的模型侧与 `visibility: ["app"]` 视图专属工具，工具调用 `isError: false`。
5. **无痕卸载验证（[uninstall.ps1](../uninstall.ps1)）**：
   - 执行 `uninstall.ps1 -TargetDir <isolated_dir> -DataDir <isolated_data> -PurgeData`，退出码 `0`，目标目录与本地缓存目录 100% 清理完毕，且全程**零桌面/开始菜单 `.lnk` 快捷方式触碰、零注册表自启残留**。

---

## 3. G-02：`packages/core <-> packages/cf-hub` 真实跨包字节级联调审计

审计构建了完全不经过 Mock 适配层的跨包内存联调测试台：左端实例化 [packages/core/src/runtime.ts](../packages/core/src/runtime.ts) 的真实 `FamilyControlRuntime`（挂载增量 `transcript.jsonl` 与模拟本机 LS），右端直连 [packages/cf-hub/src/index.ts](../packages/cf-hub/src/index.ts) 的 `worker.fetch` 与 `FamilyHubDO`（底层挂载真实 Node `DatabaseSync` 执行 [0001_init.sql](../packages/cf-hub/migrations/0001_init.sql) 完整 DDL）。

```mermaid
sequenceDiagram
    participant Admin as "管理面板 (agy.example.com · Access RS256 JWT)"
    participant Core as "桌面插件 (FamilyControlRuntime · Ed25519 + AES-256-GCM)"
    participant Worker as "CF Worker (Host 物理隔离网关)"
    participant DO as "FamilyHubDO (嵌入式 SQLite + 休眠 WS)"
    participant D1 as "Cloudflare D1 (0001_init.sql · 零明文 PII)"

    Admin->>Worker: "1. POST /api/v1/dashboard/bootstrap (e2ee_strict)"
    Worker->>D1: "初始化 families + admin family_accounts + 默认策略"
    Admin->>Worker: "2. POST /api/v1/dashboard/enroll-code"
    Worker->>D1: "写入 15m 一次性绑定码 SHA-256 哈希"
    Core->>Worker: "3. POST /api/v1/agent/enroll (SPKI 公钥 + E2EE 设备名)"
    Worker->>D1: "原子核销绑定码并注册 active 设备公钥"
    Core->>Worker: "4. POST /api/v1/sync/pulse (E2EE 事件 + Untouched 桶 + acquire/renew 租约)"
    Worker->>DO: "7 行 Ed25519 验签通过 -> DO seen_nonces 防重放 + ingested_events 幂等入账"
    DO->>D1: "5. alarm() 批量 UPSERT usage_events 与 usage_rollups_daily"
    Core->>Worker: "6. POST /api/v1/agent/grant-request (E2EE grant_note)"
    Core->>Worker: "7. GET /api/v1/sync/ws (Sec-WebSocket-Protocol: agy-fc-ws-v1, auth.*)"
    Worker->>DO: "101 Upgrade (回显 Sec-WebSocket-Protocol: agy-fc-ws-v1)"
    Admin->>Worker: "8. 解密 grant_note 并 POST /api/v1/dashboard/grants (approved) + 解密 D1 events"
    Core->>Worker: "9. DELETE /api/v1/agent/self-erase (空包体 Ed25519 签名一键抹除)"
    Worker->>DO: "事务清空 active_leases / pending_d1_flush / ingested_events 并断开 WS"
    Worker->>D1: "吊销设备并物理删除该设备 usage_events 记录"
```

### 跨包全链路 8 步实测核验记录（修复后复测）

| 步骤 | 跨包交互动作 | 关键密码学与协议断言 | 复测状态 |
| :---: | :--- | :--- | :---: |
| **Step 1** | 管理员首次 `POST /api/v1/dashboard/bootstrap` | Cloudflare Access RS256 JWKS 验签 + `SERVER_ACCESS_PEPPER` 登录盲哈希 + `member_profile` AAD 密文落库 -> `HTTP 201` | **PASS** |
| **Step 2** | 管理员签发 15 分钟一次性设备绑定码 | `POST /api/v1/dashboard/enroll-code` -> D1 仅存 `code_sha256` -> `HTTP 200` | **PASS** |
| **Step 3** | `runtime.enrollFamilyHub(...)` 注册设备并自动触发首轮 `refreshNow()` | 派生 $K_{\text{blind}}$ / $K_{\text{e2ee}}$，生成 `Ed25519` 密钥对封入保险箱，核销一次性码并完成首轮无状态脉冲 -> `enrolled: true` | **PASS** |
| **Step 4a** | `e2ee_strict` 模式下扫描增量 `transcript.jsonl` 并获取 `acquire` 重型群智租约（含 `Untouched` `gemini-5h` 空 `resetAtMs: null`） | `POST /api/v1/sync/pulse` `HTTP 200`，返回 `myBucketBudgets`（2 桶），`Untouched` 桶不触发 SQLite `NOT NULL` 异常 | **PASS** |
| **Step 4b** | 切换 `pseudonymous_standard`（`e2eeDetailBlob: null`）追加第 2 步对话并发送 `leaseAction: { op: "renew" }` | `POST /api/v1/sync/pulse` `HTTP 200`，本地 `outbound_events_queue` 未同步积压行数归零（`cnt === 0`） | **PASS** |
| **Step 5** | 触发 `FamilyHubDO.alarm()` 5 分钟定时刷盘 | D1 `usage_events` 精确写入 `2` 行，D1 `usage_rollups_daily` 预聚合写入 `1` 行，`pending_d1_flush` 清空且 `ingested_events` 保留幂等基线 | **PASS** |
| **Step 6** | `runtime.requestQuotaOverride(...)` 临时提额 + `Sec-WebSocket-Protocol` 休眠 WS 握手 + 管理员审批 | `POST /api/v1/agent/grant-request` `HTTP 201`；`GET /api/v1/sync/ws` 凭 `Sec-WebSocket-Protocol: agy-fc-ws-v1, auth.<b64url>` 完成验签并回显 `agy-fc-ws-v1`；管理员使用 $K_{\text{e2ee}}$ 成功解密 `grant_note` 并批准提额 | **PASS** |
| **Step 7 & 8** | 管理员读取 `summary`/`trends`/`members`/`events` 解密 `event_detail` + 客户端 `selfEraseAndLeaveFamily()` | 浏览器侧 AAD 校验并还原 `claude-opus-4-6` 4 维 Token 明细；随后执行 `DELETE /api/v1/agent/self-erase`，D1 `usage_events` 被抹除归零（`cnt === 0`），本地保险箱清空并退回离线模式 | **PASS** |

---

## 4. 终审期间捕获并闭环修复的 4 项跨包缺陷记录

本次独立审计在首轮跨包实测中成功拦截了 **3 项跨包协议不一致缺陷** 与 **1 项生产文档滞后问题**（均由对应模块负责人在不越界的前提下完成修复并经独立复测 100% 通过）：

1. **[已修复 · 高危跨包断路] `AGENT_API_HOST` 缺失 `POST /api/v1/agent/grant-request` 路由及备用适配器路径不一致**
   - **初审现象**：`packages/core` 的 `requestQuotaOverride()` 向 `AGENT_API_HOST` 发送 `Ed25519` 签名的 `POST /api/v1/agent/grant-request` 返回 `HTTP 404 not_found`；同时 `packages/mcp-app` 的 `FallbackLocalRuntimeAdapter` 使用了 `/api/v1/agent/override-request`。
   - **修复与复核**：`@cf-hub-builder` 在 [packages/cf-hub/src/index.ts](../packages/cf-hub/src/index.ts) 补齐了完整的 `POST /api/v1/agent/grant-request`（含 7 行 `Ed25519` 验签、速率限制、DO `seen_nonces` 120s 原子防重放、`family_accounts` 授权成员校验与 D1 `'pending'` 记录写入）；`@mcp-app-builder` 在 [packages/mcp-app/src/runtime-adapter.ts](../packages/mcp-app/src/runtime-adapter.ts) 统一对齐为 `/api/v1/agent/grant-request` 并将 `FamilyControlRuntime` 改为静态具名导入后重编产物。
2. **[已修复 · 高危 Schema 拒包] `Untouched` 配额桶 `resetAtMs: null`、可空 E2EE 字段与 `leaseAction.op = "renew"` 被 `cf-hub` 拒收（`HTTP 400`）**
   - **初审现象**：当某个 5h 配额桶处于 `100% Untouched`（官方 LS 省略 `resetTime`，`core` 序列化 `resetAtMs: null`）、或处于 `pseudonymous_standard` 模式（`e2eeDetailBlob: null`）、或发送租约续期 `op: "renew"` 时，`packages/cf-hub/src/types.ts` 原先仅声明 `.optional()` 而未允许 `.nullable()` 且缺少 `"renew"` 分支，返回 `400 invalid_pulse_schema`。
   - **修复与复核**：`@cf-hub-builder` 在 [packages/cf-hub/src/types.ts](../packages/cf-hub/src/types.ts) 与 [packages/cf-hub/src/family-hub-do.ts](../packages/cf-hub/src/family-hub-do.ts) 全面对齐 `BucketIdSchema`、可空 `resetAtMs`/`quotaSample`/E2EE 密文字段及 `LeaseActionRenewSchema`，并在 `window_ledger_live` 中安全处理 `resetAtMs === null`（避免违反 SQLite `NOT NULL` 约束）。
3. **[已修复 · 中危 WebSocket 握手互操作] 标准 `WebSocket` 客户端 `Sec-WebSocket-Protocol` 签名令牌鉴权与子协议回显**
   - **初审现象**：`packages/core` 的 `FamilyHibernatingWsClient` 使用标准 `new WebSocket(url, ["agy-fc-ws-v1", "auth.<base64url>"])` 传递 `Ed25519` 签名头，而 `packages/cf-hub/src/auth-ed25519.ts` 原先仅读取自定义 HTTP 头 `X-Agy-*` 且未在 `101` 响应头回显 `Sec-WebSocket-Protocol: agy-fc-ws-v1`。
   - **修复与复核**：`@cf-hub-builder` 在 [packages/cf-hub/src/auth-ed25519.ts](../packages/cf-hub/src/auth-ed25519.ts) 与 `FamilyHubDO` `/internal/ws` 中增加了 WebSocket 升级请求下的 `auth.<base64url>` 提取验签、120s Nonce 防重放与 `Sec-WebSocket-Protocol: agy-fc-ws-v1` 响应头回显。
4. **[已修复 · 文档同步] `README.md` 升级至 `v0.1.0` 生产交付态**
   - **初审现象**：`README.md` §5 仍保留第一阶段“尚未写入业务生产代码”描述，缺少构建/安装/测试命令与 `audit/04`、`audit/05` 链接。
   - **修复与复核**：`@architect` 已更新 [README.md](../README.md) §5 与 §6，完整呈现 `v0.1.0` 五大工程模块、Windows 构建/测试/安装/卸载/Cloudflare 部署向导命令及 `A-04`/`A-05` 审计证书索引。

---

## 5. G-03：Windows 11 本机运行态 Language Server 零 CDP 只读探针实测（Zero-PII）

审计脚本在 `%TEMP%` 一次性目录中直接调用 `packages/core/dist/index.js` 对当前 Windows 11 宿主正在运行的 Antigravity Language Server 执行了**纯只读、零副作用、零落盘**的实测冒烟（测试结束后于 `finally` 块彻底销毁 `%TEMP%` 目录，本报告严格遵循零 PII 规范，不记录任何真实账号标识、会话 UUID 或个人余量数值）：

| 探针函数（`packages/core/src/ls-client.ts`） | 实测耗时 | 实测功能与隐私合规表现 | 规格目标 | 裁决 |
| :--- | :---: | :--- | :---: | :---: |
| `discoverLocalLanguageServer()` | **`7.97 ms`** | 通过本机环境变量 / `daemon/hub_*.json` + `/healthz` 秒级定位本地回环地址与版本号，**零 `.lnk` 篡改、零 CDP 端口挂载** | `< 15 ms` | **PASS** |
| `retrieveUserQuotaSummary()` | **`8.84 ms`** | 通过标准 Connect HTTP+JSON 直连无损解析出全部 **4 个动态配额桶**（`gemini-weekly`、`gemini-5h`、`3p-weekly`、`3p-5h`）及其窗口属性 | `< 15 ms` | **PASS** |
| `getUserStatusAndBlindIdentity()` | **`80.15 ms`** | 成功解析登录状态、AI Credits 结构与 64 位十六进制 `accountBlindId`（长度 `64`）；序列化检查返回对象**不含 `email` 键且全文 0 个 `@` 字符**，原始邮箱在栈内哈希后即刻丢弃 | 内存返回 0 明文邮箱 | **PASS** |
| `inspectActiveConversationsAndSwarmTree()` | **`576.42 ms`** | 结合 `ConversationService` 只读查询、`conversation_summaries.db` 无锁快照与 `presence/*.lock` 扫描还原活跃主/子会话与群智父子边拓扑，**0 次 `SQLITE_BUSY` 锁冲突** | 无锁只读防串号预检 | **PASS** |

---

## 6. G-04 & G-05：全量自动化测试矩阵、开源清洁度与工作区隔离证书

### 6.1 全仓构建、类型检查与 34 项单元/集成测试汇总

在仓库根目录串行执行全套生产门禁，全部以 **`exit 0`** 一次性通过：

| 测试套件 / 命令 | 通过数 / 总数 | 核心覆盖验证点 | 结果 |
| :--- | :---: | :--- | :---: |
| `pnpm build` | `4 / 4` 包 | `core`（TypeScript 编译）、`hooks`（esbuild 双单文件 Bundle）、`mcp-app`（单文件 `app.html` + `server.mjs`）、`cf-hub`（严格编译校验） | **PASS** |
| `pnpm typecheck` | `4 / 4` 包 | 全仓 TypeScript `strict` 模式 `tsc --noEmit` 零类型错误 | **PASS** |
| `@agy-family-control/core` 测试套件 | **`12 / 12`** | **12 类禁传金丝雀拦截门禁**、6 类 AAD 篡改拒止、`Ed25519` 7 行规范签名、**Windows 11 真实 DPAPI + CredMan 加解密**、中文与括号路径抗锁重试、`BigInt` 微美元与未知模型旗舰预扣、增量 JSONL 流式半行/模型继承/1,000 会话 `<50ms` 跳过、**200 并发 SQLite WAL 写压无锁快照 0 `SQLITE_BUSY`**、`PersonalBypass` 0 网络请求物理静默 | **PASS** |
| `@agy-family-control/hooks` 测试套件 | **`5 / 5`** | 损坏 JSON/500ms 磁盘卡死下 `<150ms` Fail-Open `exit 0`、`lsVersion >= 2.38` 门控（旧版绝不发 `user_markdown` 或 `additionalContext`）、`PreInvocation` Turn 起点 0-Token 熔断 vs Turn 中段安全收尾、`PreToolUse` `overwrite` 自动降档、`Stop` 脱离同步 | **PASS** |
| `@agy-family-control/mcp-app` 测试套件 | **`4 / 4`** | `app.html < 10 MiB` 零外部 CDN 三面一体 UI、`<= 46` 字符工具名与 `visibility: ["app"]` 模型上下文零污染隔离、13 工具全往返与 `grant-request` E2EE 校验、独立 `server.mjs` stdio 管道启动 | **PASS** |
| `@agy-family-control/cf-hub` 测试套件 | **`8 / 8`** | `0001_init.sql` 零 PII 表结构与零内联严格 CSP 面板、物理 `Host` 隔离与 `Origin` 拒止、Access RS256 JWT + 15m 一次性绑定码 + 120s Nonce 防重放、跨 `alarm()` 刷盘幂等与 Step 修正净差值、**30,000 历史事件下仪表盘 `< 1,000 rows_read` 预算证明**、`core` 字节级互操作、`POST /api/v1/agent/grant-request` + 可空/续期 Schema + `Sec-WebSocket-Protocol` 升级 | **PASS** |
| `scripts/test-ops.test.mjs` 运维套件 | **`5 / 5`** | `check-oss-clean.mjs` 正向通过与 **6 类脏数据负向必拦测试**、`sidecars/monitor/main.mjs` 无 SDK 优雅降级、Unicode 路径 `install.ps1` / `uninstall.ps1`、真实 `agy.exe plugin validate --strict` | **PASS** |
| **合计（`pnpm test`）** | **`34 / 34`** | **0 失败 · 0 跳过 · 100% 通过** | **PASS** |

### 6.2 GitHub 开源零 PII 门禁、链接/Mermaid 语法与相邻工作区零污染核验

1. **开源 6 规则门禁（[scripts/check-oss-clean.mjs](../scripts/check-oss-clean.mjs)）**：
   - 运行 `node ./scripts/check-oss-clean.mjs --allow-owner-runbook`：扫描全仓源码、配置模板、脚本、技能与文档（含本报告），**`0 errors, 0 warnings`**。
   - 确认 [plugin.json](../plugin.json)、[hooks.json](../hooks.json)、[mcp_config.json](../mcp_config.json)、[packages/cf-hub/wrangler.jsonc.example](../packages/cf-hub/wrangler.jsonc.example) 100% 使用 `example.com` 中立占位符，且仓库内不存在未忽略的私有 `wrangler.jsonc`、`.db`、`.sqlite`、`.wal`、`.shm` 或临时日志文件（`StrayFilesCount = 0`）。
2. **Markdown 相对链接与 Mermaid 渲染兼容性**：
   - 全仓 `README.md`、`docs/01~03`、`audit/01~05` 所有相对文件链接均指向真实存在的文件；所有 ` ```mermaid ` 代码块均采用受支持图类型且含特殊字符节点均使用双引号包裹，零 HTML 标签残留。
3. **相邻目录与工作区零误改证明**：
   - 经文件系统时间戳与状态核查，`agy-powertools-main`（除本项目子目录 `agy-family-control` 外）、`agy-family-monitor-main` 及宿主其他工作区目录在审计与构建全程保持 **`0` 文件修改**。

---

## 7. 独立终审签发声明

兹证明 **`agy-family-control` `v0.1.0`** 的 Windows 原生插件清单、Lifecycle Hooks 0-Token 护栏、零 CDP `<15ms` Language Server 直连探针、增量 JSONL + 无锁只读 SQLite 双轨计量引擎、三面一体 MCP App、四层零知识 E2EE 密码学链路、自托管 Cloudflare `FamilyHubDO` + D1 预聚合后端以及零提权安装/卸载与开源清洁度门禁脚本，均已通过独立端到端构建与实测验收，**100% 满足全部功能、性能、隐私安全与开源合规要求**。

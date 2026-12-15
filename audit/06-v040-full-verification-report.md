# 06 — `v0.4.0` 全仓独立 QA、安全与发布就绪终审报告

> 历史资料。本文保留当时的设计、版本和验收结果。当前操作、故障处理及下载入口请查阅[维护中的文档](../docs/README.md)。

- **项目名称**：`agy-family-control`（Windows 原生零知识 Antigravity 家庭配额协同、0-Token 预算护栏与合规账号管理插件）
- **被审版本**：`v0.4.0` 全栈 Monorepo（`packages/core`、`packages/cf-hub`、`packages/hooks`、`packages/mcp-app`、`sidecars/monitor`、`rules/AGENTS.md`、`skills/family-control`、`install.ps1`、`uninstall.ps1`、`scripts/*`、`.github/workflows/ci.yml` 及全套双语文档）
- **审计角色**：独立 QA、安全与发布就绪验证员（`qa-verifier`）
- **实测宿主环境**：Windows 11 x64 · Node.js `v24.22.3`（内置 `node:sqlite` + WebCrypto）· `pnpm` Workspace · Wrangler `4.172.1` · Antigravity CLI `agy.exe --strict`
- **初审结果（Pass 1）**：`NO-GO`（检出 1 项 P0 CI/发布阻断缺陷 + 2 项 P1 跨包契约偏差 + 1 项 P2 文案瑕疵）
- **终审裁决（Pass 2）**：**GO（100% 通过 · 全部 4 项缺陷闭环验证 · 87/87 全仓测试通过 · 0 遗留阻断项 · 准予 `v0.4.0` 开源发布与生产部署）**

---

## 1. 全仓构建、类型检查、测试矩阵与强制门禁结果（Pass 2 最终实测）

| 序号 | 检查项 / 执行命令 | Pass 1 | Pass 2 退出码 | Pass 2 实测结果 | 最终判定 |
| :---: | :--- | :---: | :---: | :--- | :---: |
| 1 | `pnpm build` | PASS | `0` | 全部 4 包编译与打包成功（含最新 `core/dist` `diagnostics.ts` 内联）：`dist/hooks/hook-runner.mjs` (`111.0 KiB`)、`dist/hooks/sync-detached.mjs` (`612.9 KiB`)、`dist/mcp-app/app.html` (`495.7 KiB < 512 KiB`)、`dist/mcp-app/server.mjs` (`1,693.8 KiB`) | **PASS** |
| 2 | `pnpm typecheck` | PASS | `0` | `core`、`cf-hub`、`hooks`、`mcp-app` 全部 `tsc --noEmit` 0 错误 | **PASS** |
| 3 | `pnpm test` | 86/86 | `0` | 全仓 **87 / 87 PASS**（0 fail, 0 skipped）：`core` **36/36**（新增 `sidecar-heartbeat.json` 优先读取回归用例）、`cf-hub` **24/24**（`cf-hub` 12 + `v4-upgrade` 9 + `web-ui-v040` 3）、`hooks` **12/12**、`mcp-app` **5/5**（新增多窗口 `getAttachedTargetCount` 回归断言）、`scripts/test-ops.test.mjs` **10/10** | **PASS** |
| 4 | `pnpm check:oss` | PASS | `0` | `Scanned 176 files + agy.exe plugin validate --strict (0 errors, 0 warnings) [mode: strict-public]` | **PASS** |
| 5 | `agy plugin validate --strict .` | PASS | `0` | `skills 1 · agents 0 · rules 1 · hooks 1 · mcpServers 1 · sidecars 1` — `0 errors, 0 warnings` | **PASS** |
| 6 | `.github/workflows/ci.yml` 临时 `.jsonc` Wrangler dry-run 步骤 | FAIL (P0) | `0` | 实测执行 CI 同款 PowerShell 代码块（复制 `wrangler.jsonc.example` 至临时 `wrangler.ci-dryrun.jsonc` → `npx --yes wrangler deploy --dry-run` → `finally` 物理删除）：`Total Upload: 1101.38 KiB / gzip: 217.59 KiB`，5 个绑定（`FAMILY_HUB`、`DB`、`AGENT_RATE_LIMITER`、`ENROLL_RATE_LIMITER`、`RL_DASHBOARD`）+ 4 个环境变量完整，退出码 `0`，执行后临时文件不存在（`TMP_WRANGLER_EXISTS_AFTER=False`） | **PASS** |

---

## 2. 跨包一致性与接口契约审计

### 2.1 全仓版本号同步（`0.4.0`）

| 目标文件 | 实测版本号 | 判定 |
| :--- | :---: | :---: |
| `package.json` | `0.4.0` | **PASS** |
| `plugin.json` | `0.4.0` | **PASS** |
| `packages/core/package.json` | `0.4.0` | **PASS** |
| `packages/cf-hub/package.json` | `0.4.0` | **PASS** |
| `packages/hooks/package.json` | `0.4.0` | **PASS** |
| `packages/mcp-app/package.json` | `0.4.0` | **PASS** |
| `packages/mcp-app/src/server.ts`（`APP_VERSION` @ `src/types.ts:39`） | `0.4.0` | **PASS** |
| `packages/mcp-app/src/ui/app.ts`（`APP_VERSION` @ `src/types.ts:39`） | `0.4.0` | **PASS** |
| `sidecars/monitor/composer-hud-client.js:19`（`HUD_VERSION`） | `0.4.0` | **PASS** |
| `sidecars/monitor/main.mjs:30`（`SIDECAR_VERSION`） | `0.4.0` | **PASS** |
| `packages/hooks/src/hook-runner.ts:174,345` | `0.4.0` | **PASS** |

### 2.2 Web 控制台 HTML / 静态资源同步与 CSP 审计

- `packages/cf-hub/web/index.html` 与 `packages/cf-hub/src/web-assets.ts` 中的 `DASHBOARD_HTML` **100% 字节一致**（原始字节及 LF 归一化均完全相等）。
- 严格 CSP 合规核验：`0` 个内联 `<style>` 标签、`0` 个内联 `style=` 属性、`0` 个内联 `on*=` 事件处理器（HTML 与 JS 模板字符串均为 `0`）、`0` 个外部 CDN URL / `@import` / `url(http...)` 引用。

### 2.3 跨包 Wire 协议与接口契约核验

1. **`packages/core` ↔ `packages/cf-hub`**：**PASS**
   - 全部 13 个 Agent/Sync 端点 1:1 完全对齐（含 `/api/v1/agent/identity-probe`、`/api/v1/agent/grant-withdraw`、`/api/v1/agent/slot-queue`）。
   - `SyncPulse` 全量 v0.4.0 新增请求/响应字段（`promptCredits`、`calibrationSamples`、`knownPriceCatalogVersion`、`reportingPaused`、`droppedRestricted`、`priceCatalog`、`priceCatalogVersion`、`slotQueue`、`isOwnOtherDevice`、`elasticFreezeFloorPpm`、`elasticFrozen`、`myVote`、`requesterAccountBlindId`、`bucketOfficialRemainingPpm`、`rejectCount`、`requiredApprovals`、`expiresAtMs`、`quorumMode`、`roomKeyWraps`、`memberEcdhPublicJwk`）两侧完整存在。
   - `chat_msg` AAD 绑定 `timeScope: "0"`（兼容旧时间戳回退解密）；聊天明文上限统一为 `1,000` 字符（`packages/core/src/runtime.ts:119`、`packages/mcp-app/src/server.ts:1936`、`packages/mcp-app/src/ui/app.ts:111`、`packages/cf-hub/src/web-assets.ts:4527`）。
2. **`packages/cf-hub/src/web-assets.ts` ↔ `packages/cf-hub/src/index.ts` & `types.ts` & `d1-storage.ts`**：**PASS**
   - 逐条审计 `DASHBOARD_JS` 全部 57 处 `/api/v1/dashboard/*` 调用（含 WebSocket、动态 `:blindId` / `:grantId/withdraw` / `:codeHash` / `:webhookId` / `:webhookId/test` 路径）：**0 拼写错误、0 404 路径、0 HTTP 方法偏差**。
   - 核验所有请求体键名、8 个 Webhook 事件复选框枚举（`.wh-ev-cb` 8/8 通过 `WebhookEventTypeSchema`）与分页游标/响应键名（`nextBeforeMinuteMs`、`nextBeforeMs`、`nextBeforeEventId`、`entries`、`codes`、`versions`），全部精确对齐。
3. **`packages/mcp-app/src/ui/app.ts` ↔ `packages/mcp-app/src/server.ts` & `runtime-adapter.ts`**：**PASS（Pass 2 复审闭环）**
   - 工具面注册 37 个工具（7 个模型可见 + 30 个 `visibility: ["app"]`）+ 2 个资源（`ui://family-control/app.html`、`family-control://quota/current`）；`app.ts` 调用的全部 29 个 `ui_*` 工具均已注册，参数与返回字段 100% 匹配。
   - Pass 1 检出的 `D-QA-03` 已闭环：`runtime-adapter.ts:516,564` 与 `server.ts:2630,2666` 已优先调用 `getAttachedTargetCount?.()`（兼容回退 `getAttachedCount?.()`），且 `mcp-app.test.ts` 已覆盖多窗口计数回归断言。
4. **`sidecars/monitor/composer-hud-bridge.mjs` ↔ `packages/hooks/src/sync-detached.ts` ↔ `sidecars/monitor/composer-hud-client.js`**：**PASS**
   - `composer-hud-bridge.mjs` 与 `hook-runner.ts` 传入的全部 CLI 参数（`--mode`、`--action`、`--lease-op`、`--workload`、`--lease-id`、`--bucket-id`、`--transcript`、`--conversation-id`）以及全部 8 个 `--action` 子命令均与 `sync-detached.ts` 完全匹配。
   - `composer-hud-client.js` 通过 `__agyFcSend` 发出的 9 类 `action` 全部在 `composer-hud-bridge.mjs` 有对应分支；`window.__agyFcHud.update` 与 `window.__agyFcHud.notify` 双向对齐。
5. **`hooks.json` ↔ `packages/hooks/src/hook-runner.ts` ↔ `sidecars/monitor/main.mjs` ↔ `packages/core/src/diagnostics.ts`**：**PASS（Pass 2 复审闭环）**
   - `hooks.json` 全部 6 个事件（`SessionStart`、`PreInvocation`、`PreToolUse`、`PostToolUse`、`PostInvocation`、`Stop`）严格保持相对路径 `./dist/hooks/hook-runner.mjs`（0 处 `${PLUGIN_ROOT}`），`hook-runner.ts` 6/6 事件完整覆盖。
   - `rules/AGENTS.md` 实测大小 **454 UTF-8 字节**（`< 500 B` 红线通过）。
   - Pass 1 检出的 `D-QA-02` 已闭环：`packages/core/src/diagnostics.ts:307-371` 已优先读取 `sidecar-heartbeat.json`（`pid`、`heartbeatMs`、`hudAttached`、`activeTargets`）并向后兼容回退 `sidecar-status.json` / `hud-status.json`，已在 `v040-core-upgrade.test.ts` 新增单元测试验证通过并经 `pnpm build` 重新打包入 `dist/`。

---

## 3. 用户范围与合规红线核查（#16）

| 核查项 | 实测结论 | 详情 |
| :--- | :---: | :--- |
| **Windows-only 范围** | **PASS** | 仓内 `0` 个 `.sh` 脚本；`README.md`、`README.en.md`、`CHANGELOG.md`、`SECURITY.md`、`PRIVACY.md` 零死链或虚假 macOS/Linux 安装承诺 |
| **外部 Webhook 严格限定 `generic` + `telegram`** | **PASS** | D1 `CHECK (channel_type IN ('generic', 'telegram'))`、Zod `WebhookChannelTypeSchema` 及 Web UI 选项均严格限定；仓内零飞书/企微/钉钉/Discord/Bark/ntfy Webhook 通道残留 |
| **E2EE 家庭生命周期台账闭环** | **PASS** | 12 个月 Google Play 跨组冷却计算 + 续费分摊与 T-7/T-3/T-1 提醒 + 家庭公约卡 + “先私后群”双语软外交模板已在 `core`、`cf-hub`（`0003` + `GET/PUT /api/v1/dashboard/family-ledger` + Web UI）及 `mcp-app` 全链路接通 |
| **`pseudonymous_standard` 前端禁用** | **PASS** | `packages/cf-hub/web/index.html:341` 明确 `disabled` 并标注 `Coming Soon` |
| **诚实披露可选被动 CDP HUD** | **PASS** | `README.md`、`README.en.md`、`SECURITY.md`、`PRIVACY.md`、`plugin.json`、`install.ps1`、`sidecars/monitor/main.mjs` 均明确区分“100% 原生零 CDP 核心功能”与“可选被动 loopback CDP 输入框 HUD 增强”；全仓中文文案笔误已 100% 清零（`0` 处残留） |
| **严禁红线（`overwrite.model` / OAuth 提取 / 代理拼号 / 自动唤醒）** | **PASS** | 源码与运行时文件中 0 处违规实现 |

---

## 4. 生产数据库迁移与实时部署就绪度

### 4.1 存量非空数据库顺序迁移实测（`0001` → `0002` → 写入全表合成存量数据 → `0003`）

- 使用 Node.js 内置 `node:sqlite`（`DatabaseSync(':memory:')`，开启 `PRAGMA foreign_keys = ON`）先执行 `0001_init.sql` + `0002_v2_family_upgrade.sql`，随后向全部 20 张既有表写入模拟生产存量行，最后应用 `0003_v4_family_upgrade.sql`：
  - 执行结果：**0 错误**（无 `ALTER TABLE` / `CHECK` / 外键冲突）。
  - `PRAGMA integrity_check`：`ok`；`PRAGMA foreign_key_check`：`[]`（0 违规）。
  - 迁移后表总数：**27 张**；`price_catalog` 2026-12 种子行数：**20 行**。
  - 存量 `families`、`family_accounts`、`quota_override_grants` 记录完整保留且自动获得合法默认值（`voting_quorum_mode = 'all'`、`voting_ttl_minutes = 30`、`status = 'active'`）。
  - `family_notification_webhooks` `CHECK` 约束实测拒绝全部 6 种已排除通道并放行 `generic` 与 `telegram`。

### 4.2 本机 `packages/cf-hub/wrangler.jsonc` 就绪度布尔核验（严格脱敏）

> 遵循严格零泄露规范，本节仅输出布尔/日期状态，绝不读取或回显任何域名、账户 ID、D1 UUID 或密钥。

```json
{
  "exists": true,
  "hasRLDashboardBinding": true,
  "compatibilityDate": "2025-03-01",
  "wranglerDryRunPass": true
}
```

- *运维提示*：本机 `wrangler.jsonc` 已具备 `RL_DASHBOARD` 绑定且 `wrangler deploy --dry-run` 通过；其 `compatibility_date` 为 `2025-03-01`（模板 `wrangler.jsonc.example` 为 `2026-12-01`），后续生产上线前可按需升级本地 `compatibility_date`。

### 4.3 Git 跟踪状态与开源清洁度

- `git ls-files private-ops/ packages/cf-hub/wrangler.jsonc .local-ops/` 输出为空（上述私有路径均被 `.gitignore` 正确忽略，未被跟踪或暂存）。
- `git status --short` 仅包含预期 v0.4.0 变更与本报告，无任何临时 `.jsonc`、调试日志或 `.db` 残留。

---

## 5. Pass 1 检出缺陷闭环追踪表（Pass 2 全部 VERIFIED CLOSED）

| 缺陷编号 | 严重级 | 责任角色 | 精确定位（`file:line`） | Pass 2 修复复审状态 |
| :---: | :---: | :---: | :--- | :---: |
| **D-QA-01** | **P0** | `ops-docs-eng` | `.github/workflows/ci.yml:44-53`、`scripts/test-ops.test.mjs:448-451` | **CLOSED & VERIFIED** — CI 复制 `wrangler.jsonc.example` 至临时 `wrangler.ci-dryrun.jsonc` 并通过 `npx --yes wrangler deploy --dry-run` 验包（exit `0`），`finally` 物理清理无残留 |
| **D-QA-02** | **P1** | `core-eng` | `packages/core/src/diagnostics.ts:307-371`、`packages/core/test/v040-core-upgrade.test.ts` | **CLOSED & VERIFIED** — 优先读取 `sidecar-heartbeat.json` 并兼容回退 `sidecar-status.json` / `hud-status.json`，新增单测通过且已重打进 `dist/` |
| **D-QA-03** | **P1** | `mcp-ui-eng` | `packages/mcp-app/src/runtime-adapter.ts:516,564`、`packages/mcp-app/src/server.ts:2630,2666` | **CLOSED & VERIFIED** — 优先调用 `getAttachedTargetCount?.()`（兼容回退 `getAttachedCount?.()`），已新增多窗口回归断言并验证通过 |
| **D-QA-04** | **P2** | `ops-docs-eng` / `hud-sidecar-eng` | `plugin.json:5`、`sidecars/monitor/main.mjs` | **CLOSED & VERIFIED** — 文案笔误已全面修正，全仓业务文件剩余命中数为 `0` |

# `agy-family-control` 独立技术、安全与开源合规质量核验报告（QA Certificate）

> 历史资料。本文保留当时的设计、版本和验收结果。当前操作、故障处理及下载入口请查阅[维护中的文档](../docs/README.md)。

- **文档编号**：`audit/04-independent-verification-report`
- **核验角色**：`verifier`（独立技术架构、密码学安全与 GitHub 开源质量审计员）
- **核验范围**：`agy-family-control` 全量交付物（[`README.md`](../README.md)、[`docs/01`](../docs/01-整体可行性与风险合规审核报告.md)、[`docs/02`](../docs/02-需求机制优化与Antigravity原生增强方案.md)、[`docs/03`](../docs/03-功能构建蓝图与技术架构规格书.md)、[`audit/01`](./01-existing-docs-and-monitor-audit.md)、[`audit/02`](./02-antigravity-mechanisms-and-powertools-audit.md)、[`audit/03`](./03-cloudflare-domain-privacy-and-oss-audit.md)）及同级既有工作区隔离性
- **核验基准**：Windows 11 本机 `agy.exe plugin validate --strict` 实机校验、Antigravity 官方内置规范（`agy-customizations`、`plugin`、`mcp-app-development`、`conversations`、`ui-plugin-navigation`、`automation`）、Python `sqlite3` 内存引擎实跑模拟、Node.js 22+ 原生 `crypto.subtle`（WebCrypto）密码学端到端验算、Cloudflare Workers Free Tier 2026 计费模型独立重算
- **最终签发结论**：🟢 **100% 通过（PASS · 0 残余缺陷 · 0 PII 泄漏 · 0 严格校验告警）**

---

## 目录

1. [第一章：独立核验总览与签发结论](#第一章独立核验总览与签发结论)
2. [第二章：四大核心维度程序化与人工交叉核验明细](#第二章四大核心维度程序化与人工交叉核验明细)
3. [第三章：审校期间检出并已闭环修复的工程缺陷台账](#第三章审校期间检出并已闭环修复的工程缺陷台账)
4. [第四章：终审自动化门禁复验矩阵与开源发布前提示](#第四章终审自动化门禁复验矩阵与开源发布前提示)

---

## 第一章：独立核验总览与签发结论

作为与架构编写（`architect`）及三路专项初审（`doc-auditor`、`agy-auditor`、`cf-privacy-auditor`）完全解耦的独立核验方，本轮审计拒绝“仅凭文字阅读主观放行”，采用 **「实机 CLI 严格校验 + 内存 SQLite 幂等故障注入 + Node.js WebCrypto 原语实跑 + 全目录 AST/正则扫描」** 四重实证手段，对 `agy-family-control` 全部架构与审计文档执行了严苛核验。

```mermaid
flowchart LR
    subgraph Targets["受审交付物 (8 份纯 Markdown 文档)"]
        Docs["总控规格层 · README.md + docs/01..03"]
        Audits["专项审计层 · audit/01..04"]
    end

    subgraph Harness["独立程序化实证核验引擎"]
        P1["Pillar 1: Zero-PII & OSS 清洁度扫描 · 5181 个本机 UUID 零交集校验"]
        P2["Pillar 2: agy.exe plugin validate --strict · 官方内置规范逐字段比对"]
        P3["Pillar 3: SQLite3 DDL & 跨刷盘幂等模拟 · Node 22 WebCrypto 6 类 AAD 实测"]
        P4["Pillar 4: 相对链接 & GFM 锚点解析 · Mermaid 零 HTML 标签语法检查"]
    end

    Docs --> P1 & P2 & P3 & P4
    Audits --> P1 & P4
    P1 & P2 & P3 & P4 --> Verdict["🟢 终审裁定: 100% PASS (0 错误 · 0 警告)"]
```

- **初审检出并拦截的真实隐患**：首轮程序化核验成功捕获并拦截了 **5 类高价值工程缺陷**——包括 `docs/03` 初版清单在实机 `agy.exe plugin validate --strict` 下触发 **4 项 Error + 4 项 Warning（导致 `hooks.json` 整文件被加载器跳过）**、Hook 输入输出混入非 Antigravity ProtoJSON 字段（`sessionId`、`toolName`、`additionalContext`）、`FamilyHubDO` 在 5 分钟 `alarm()` 刷盘清空缓冲区后收到重传或同 `step_index` 修正时的双计漏洞、`peerActiveLeases` 隐私裁剪信封下的 E2EE AAD 解密闭环缺失，以及 Mermaid 节点标签内嵌未闭合 `<session>` HTML 标签渲染缺陷。
- **跨角色修复与终审闭环**：所有问题均已通过看板定向派发责任作者原位修复，并经第二轮全量自动化脚本与实机命令复验 **100% 归零**。全过程严格遵守工作区只读边界，未向 `agy-family-control` 混入任何业务源码或临时脚本，同级既有仓库零意外改动。

---

## 第二章：四大核心维度程序化与人工交叉核验明细

### 2.1 维度一：Zero-PII 隐私扫描、GitHub 开源清洁度与工作区物理隔离核验

通过自动化 Python 扫描脚本对 `agy-family-control/` 下全部文件及外部相邻目录进行了逐字节核查：

| 核验子项 | 核验方法与判定准则 | 实测结果 | 结论 |
| :--- | :--- | :--- | :---: |
| **本机开发者身份与路径零残留** | 全文大小写不敏感扫描本机 Windows 登录用户名、`[A-Za-z]:\Users\(?!Public\|Default\|<)`、`/Users/<real>`、`/home/<real>` | 全 8 份文件命中数均为 **`0`**（所有路径均规范化为 `%USERPROFILE%`、`%APPDATA%`、`%LOCALAPPDATA%` 或 `C:\Users\<user>` 占位符） | **PASS** |
| **本机 `~/.gemini` 真实 UUID 零交集** | 提取本机 `%USERPROFILE%\.gemini` 下全部 **5,181 个**真实会话/目录 UUID 集合，与文档内所有 UUID 正则匹配项求交集 | 文档仅含全零占位 UUID `00000000-...` 与合成示例 UUID（`11111111-...`、`22222222-...`），与本机真实 UUID 交集严格为 **`0`** | **PASS** |
| **邮箱、密钥令牌与公网 IP 零泄漏** | 扫描非 `@example.com` / `@example.org` 邮箱、PEM 私钥、Google OAuth 前缀（`'ya29' + '.'` / `'1//' + '0'`）、JWT 三段式令牌、GitHub PAT、CF Token 及非回环 IPv4 | 非示例域邮箱 **`0` 命中**；真实或静态伪造令牌字面量 **`0` 命中**；IPv4 除本地回环 `127.0.0.1` 外 **`0` 命中** | **PASS** |
| **私有域名作用域与配置模板中立性** | 校验 1.0 历史私有域名仅出现在 [`audit/01`](./01-existing-docs-and-monitor-audit.md) 历史审计上下文；校验公开文档与配置模板不含任何维护者自有生产域名 | 全仓所有 `json` / `jsonc` 配置与协议代码块及 [`docs/03` §5.5 附录 A](../docs/03-功能构建蓝图与技术架构规格书.md#第五章cloudflare-后端规格familyhubdo--d1--混合协议--双子域自托管部署指南) 部署指南 **100% 域名中立**（固定使用 `agy.example.com`、`agy-api.example.com`、`primary-shop.example.org` 与全零 `database_id`） | **PASS** |
| **纯设计阶段产物纯净度与邻仓零改动** | 遍历 `agy-family-control` 检查非 `.md` 文件（`.ts`/`.js`/`.mjs`/`.rs`/`.sql`/临时文件）；对比相邻三大目录文件 `mtime` 与 `git status` | `agy-family-control` 内非 `.md` 文件数为 **`0`**；自本轮任务启动以来，同级既有 Web 工作区、`agy-family-monitor-main` 与 `agy-powertools-main` 修改文件数均为 **`0`** | **PASS** |

---

### 2.2 维度二：Antigravity Windows 原生扩展机制实机与内置文档逐项核对

将 [`docs/01`](../docs/01-整体可行性与风险合规审核报告.md)、[`docs/02`](../docs/02-需求机制优化与Antigravity原生增强方案.md)、[`docs/03`](../docs/03-功能构建蓝图与技术架构规格书.md) 与 [`audit/02`](./02-antigravity-mechanisms-and-powertools-audit.md) 中的每一项原生声明，逐一对照本机内置权威文档与 `agy.exe` CLI（`%LOCALAPPDATA%\agy\bin\agy.exe`）实机行为验证：

1. **实机 `agy.exe plugin validate --strict` 零告警验证**：
   - 从 [`docs/03` §1.2](../docs/03-功能构建蓝图与技术架构规格书.md#第一章monorepo-工程目录结构与-antigravity-原生清单规格) 直接程序化提取 `plugin.json`、`hooks.json` 与 `mcp_config.json` 原始 JSON 代码块，在隔离沙箱补齐占位 `assets/logo.svg`、`skills/family-control/SKILL.md` 与构建入口文件后执行 `agy.exe plugin validate --strict`：
   - **实机输出**：`skills 1 · agents 0 · rules 0 · hooks 1 · mcpServers 1 · sidecars 0` → **`✔ Validation passed`（退出码 `0`，0 错误，0 警告）**。
2. **6 大 Lifecycle Hooks 事件与 camelCase ProtoJSON 严格契约核对（对照 `agy-customizations/docs/hooks.md`）**：
   - **事件集合与结构**：精确匹配官方仅有的 6 个事件（`SessionStart`、`PreInvocation`、`PostInvocation`、`PreToolUse`、`PostToolUse`、`Stop`；无 `UserPromptSubmit`）；`hooks.json` 顶层采用命名 Hook ID `"agy-family-control"`，`PreToolUse` 采用 `{ "matcher": "swarm|invoke_subagent|run_workflow", "hooks": [...] }` Grouped 结构，其余 4 个挂载事件采用 Flat 处理器数组，命令使用相对插件根目录的 `node ./dist/hooks/hook-runner.mjs <Event>`。
   - **输入/输出字段精确性**：公共输入字段严格对齐 `conversationId`、`workspacePaths`、`transcriptPath`、`artifactDirectoryPath`、`modelName`、`lastUserInput`、`hookEventName`、`cwd`；`PreInvocation` 输出严格限定为 `{"injectSteps": [...], "terminationBehavior": "" | "terminate"}`（零 `additionalContext` 未知键污染），支持 `errorMessage.userMessage` 0-Token 阻断与 `lsVersion >= 2.38` 门控下的 `systemMessage.metadata.user_markdown`（`systemMessage: ""`）零上下文软预警；`PreToolUse` 精确读取 `toolCall: { id, name, args }` + `stepIdx` 并利用顶层浅合并 `overwrite` 自动降档模型；`Stop` 校验 `fullyIdle: true` 并遵守 Fail-Open `exit 0` 铁律。
3. **MCP App、Conversations API、CLI 子命令与 `auth.json` 边界核对**：
   - `mcp-app-development`：`text/html;profile=mcp-app`（`< 10 MiB` 单文件自包含 Bundle）、`ui://` 协议、`com.google.antigravity/ui.entrypoints`（`global` + `aux_pane`）、`_meta.ui.visibility: ["app"]` 隐藏工具隔离、`app.updateModelContext()` 省流胶囊及 `global` 全屏页 `app.getHostCapabilities()` 能力门控全部与内置文档一致。
   - `conversations` 与 `agy.exe` CLI：准确区分了 `LanguageServerService`（`x-codeium-csrf-token`）与 `product.v1.ConversationService`（`x-antigravity-csrf-token`）两套请求头，并针对无参 `ListConversations({})` 默认省略子代理/Swarm 子会话的官方特性补齐了 `parentConversationId` + `swarm/members.json` + `conversation_summaries.db` 联合校验；实机执行 `agy.exe --help`、`agy.exe usage --help`、`agy.exe conversations clean --help` 确认 `agy usage --json`、`agy conversations compact` 与 `agy conversations clean --older-than 30d` 均为真实可用子命令与参数。
   - `auth.json` 与 **Windows 三级合规切号一致性**：全文（`README.md` 与 `docs/01..03`）已 100% 明确 `auth.json` 仅服务于插件外部沙箱 CLI 凭证且绝不管主账号，并**彻底肃清了“同一 Windows 系统用户下多开 `--user-data-dir` 并发登录双号”的残留建议**，统一收敛为基于 Win32 CredMan `gemini:antigravity` 物理真相的 **Tier 1（默认零凭据触碰 + 空闲/租约预检 + 原生登出重登引导）/ Tier 2（独立 Windows 本地系统账户或独立 WSL2 实例内核级隔离）/ Tier 3（默认严格关闭的纯本地 `tasklist === 0` 全排空 DPAPI 冷切）**。

---

### 2.3 维度三：Cloudflare Free Tier 容量算术独立重算、SQLite/D1 DDL 实跑与 WebCrypto 密码学验算

#### （1）Cloudflare Free Tier 每日配额算术独立验算
对照 Cloudflare Workers Free 计划每日硬上限（Worker HTTP 请求 `100,000`、DO 计费请求 `100,000`、DO 计算内存时长 `13,000 GB-s`、D1 读取 `5,000,000` 行、D1 写入 `100,000` 行），对 [`docs/01` §4.2](../docs/01-整体可行性与风险合规审核报告.md#第四章cloudflare-双域名实测裁定与免费额度数学证明) 与 [`audit/03` §2.2](./03-cloudflare-domain-privacy-and-oss-audit.md) 全部数值独立重算核对：

| 场景与方案 | Worker 请求占比验算 | DO 计费请求占比验算 | DO GB-s 占比验算 | D1 `rows_read` 占比验算 | D1 `rows_written` 占比验算 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **朴素 2.0 方案（6 人）** | `22,350 / 100,000 = 22.350%` | — | — | `4,926,150 / 5,000,000 = 98.523%` | `73,620 / 100,000 = 73.620%` |
| **`agy-family-control`（6 人家庭组）** | `138 ~ 620 / 100,000 = 0.138% ~ 0.620%` | `656 / 100,000 = 0.656%` *(文档标 0.66%)* | `1.94 / 13,000 = 0.0149%` *(文档标 0.015%)* | `3,260 / 5,000,000 = 0.0652%` *(文档标 0.065%)* | `660 / 100,000 = 0.660%` *(文档标 0.66%)* |
| **`agy-family-control`（50 人小团队）** | `550 ~ 3,800 / 100,000 = 0.550% ~ 3.800%` | `2,123 / 100,000 = 2.123%` *(文档标 2.12%)* | `7.40 / 13,000 = 0.0569%` *(文档标 0.057%)* | `62,500 / 5,000,000 = 1.250%` *(文档标 1.25%)* | `5,500 / 100,000 = 5.500%` *(文档标 5.50%)* |

- **极端无缓存下界敏感性复核**：即便假设 6 人家庭每天 60 次面板刷新**每次都在未命中 DO 内存缓存的情况下全量直查 D1 `usage_rollups_daily` 整整 30 天（`6 人 × 4 桶 × 30 天 = 720 行`）**，每日极限 D1 读行数也仅为 `60 × 720 = 43,200 行`，仅占免费版 500 万行上限的 **`0.864%`**（依然稳居 `< 1.0%` 承诺线之内！）。所有百分比与有效数字修约 100% 精确无误。

#### （2）SQLite 与 D1 SQL DDL 实跑及跨刷盘幂等/修正状态机仿真
将 [`docs/03`](../docs/03-功能构建蓝图与技术架构规格书.md) 中全部 3 组 SQL DDL（本机 `local-state.db` 3 张表、`FamilyHubDO` 内嵌 SQLite 5 张表、Cloudflare D1 `0001_init.sql` 10 张表 + `idx_events_family_time` 索引）导入 Python `sqlite3` 内存引擎实跑：
1. **语法与约束校验**：全部 18 张表主键、复合唯一键、`CHECK` 枚举/区间约束与二级索引 0 错误创建通过；D1 表结构 **100% 物理不含任何明文邮箱、半掩码邮箱、主机名或公网 IP 列**。
2. **跨 `alarm()` 刷盘重试与 `step_index` 修正仿真**：在内存引擎中依次模拟「① 首次上报 40,000 Tokens (`provisional_priced`, `120,000` 微美元) 并执行 `alarm()` 刷入 D1 清空 `pending_d1_flush` → ② 网络超时触发同载荷二次重传 → ③ 同 `step_index` 发生流式修正与正式价格重算（`48,200` Tokens, `priced`, `145,000` 微美元）并再次 `alarm()` 刷盘」。实测依靠 `FamilyHubDO` 的 `ingested_events` 持久化去重基准表与 `pending_d1_flush` 净差值列，三轮回执状态精确为 `('inserted', 'unchanged', 'updated')`，最终 D1 `usage_rollups_daily` 精确收敛为 `(steps_count=1, total_tokens=48200, cost_micro_usd=145000, provisional_count=0)`，与 `usage_events` 明细及 `window_ledger_live` 逐微美元严丝合缝，**0 重算、0 漏算**。

#### （3）Node.js 22+ 原生 WebCrypto（`crypto.subtle`）端到端密码学实证
使用 Node.js 内置 `webcrypto.subtle` 完整运行 [`docs/03` §4.1–4.2](../docs/03-功能构建蓝图与技术架构规格书.md#第四章四层零知识隐私与-e2ee-端到端加密密码学规格) 规格：
- **密钥派生与域分离**：`salt = SHA-256("agy-fc-salt-v1:" + family_id)` → `PBKDF2-HMAC-SHA256`（`600,000` 次迭代，256-bit）→ `HKDF-SHA256` 按独立 `info` 标签派生 $K_{\text{blind}}$、$K_{\text{e2ee}}$、$K_{\text{sess}}$ 三把互不推导的 32 字节密钥，并由 `HMAC-SHA256(K_sess, device_id)` 确定性派生 `device_pseudonym_key` 及大端 64 位长度前缀防碰撞 `event_id`。
- **`AES-256-GCM` 96-bit 随机 IV 与全部 6 类 AAD 防移花接木实测**：对 `member_profile`、`device_label`、`event_detail`、`rollup_detail`（绑 `day_key`）、`lease_hint`（绑 `peerActiveLeases` 公开的 `lease_id:bucket_id` 与 `expires_at_ms`，确保同伴客户端在不获知他人 `accountBlindId` 的隐私隔离前提下仍能无损解密）和 `grant_note` 全部 6 类记录完成加密/解密回环测试，生成密文 100% 匹配 Zod 严格正则 `^v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{24,}$`；对任一密文篡改 `subject_id` 或 `time_scope` 模拟跨成员/跨日期剪切粘贴攻击时，WebCrypto 100% 抛出 GCM 128-bit AuthTag 认证失败异常。
- **`Ed25519` 7 行规范签名与防重放**：验证包含 `<X-Agy-Device-Id>` 的 7 行 `\n` 分隔规范原文在 `Ed25519` 下的签名、验签与跨设备篡改拒绝 100% 通过，配合 `±60s` 时间窗与 `FamilyHubDO` `seen_nonces`（`120s` TTL）形成完整防重放闭环。

---

### 2.4 维度四：Markdown 链接、GFM 标题锚点与 Mermaid 渲染兼容性核验

- **全量链接与锚点解析**：自动解析全仓所有 Markdown 相对文件链接与目录 `#anchor` 锚点（含中文标点剥离后的 GitHub Flavored Markdown 标题 Slug 映射），**100% 指向真实存在的文件与精确匹配的章节标题（0 死链）**。
- **全量 Mermaid 图表语法与零 HTML 标签核验**：全仓所有 `mermaid` 代码块均使用受支持标准图类型（`flowchart TB/TD/LR`、`sequenceDiagram`、`stateDiagram-v2`）；所有包含括号、斜杠或特殊字符的节点标签均已使用双引号规范包裹（如 `id["..."]`、`D1[("...")]`），且 **0 处使用 `<br/>`、`<session>`、`&lt;...&gt;` 等易引发 SVG/XHTML 解析断裂的 HTML 标签或裸尖括号**。

---

## 第三章：审校期间检出并已闭环修复的工程缺陷台账

下表完整记录本轮独立核验在初审阶段拦截、并通过看板协作（`#11` → `#16`）由各责任作者修复完毕的全部缺陷：

| 缺陷编号 | 涉及文件与责任作者 | 初审检出问题描述 | 闭环修复结果与复验状态 |
| :---: | :--- | :--- | :---: |
| **QA-01**<br/>*(P0 阻断)* | `docs/03` §1.2<br/>(`@architect`) | 初版 `plugin.json` 含 `hooks`/`mcpServers`/`skills`/`auth` 未知顶层字段、`hooks.json` 误套 `"hooks"` 顶层键与 `[{"hooks":[...]}]` 包装且使用未展开的 `${PLUGIN_ROOT}`、`mcp_config.json` 服务名 `"family-control"` 触发 38 字符工具名前缀超长告警，实机 `agy.exe plugin validate --strict` 报 4 Error + 4 Warning（`hooks 0` 整文件被跳过）。 | 已精简 `plugin.json` 并补齐 `logo` + `suggestedPrompts`，`hooks.json` 改为 `"agy-family-control"` 命名键 + Flat/Grouped 规范结构与相对路径 `./dist/...`，MCP 服务名缩短为 `"fc"`，移除冗余 `auth.json` 并阐明对象映射边界。**实机 `--strict` 复验 0 Error / 0 Warning 通过**。 |
| **QA-02**<br/>*(P0 契约)* | `docs/03` §2.1–2.2 & `audit/02` §1.1/§2.1/§2.2<br/>(`@architect`, `@agy-auditor`) | Hook 示例混入非 Antigravity ProtoJSON 字段：将 `conversationId` 误写为 `sessionId`、将 `PreToolUse` 的 `toolCall: { id, name, args }` + `stepIdx` 误写为 `toolName`/`toolInput`、将 `Stop` 的 `"continue"` 误写为 `"block"`，并在低版本回退中提及官方 `hooks.md` 明确禁止的未知键 `additionalContext`。 | 两份文档已全量对齐官方 `hooks.md` 精确 camelCase ProtoJSON Schema，彻底清除 `additionalContext`、`sessionId`、`toolName` 等非法字段。**复验通过**。 |
| **QA-03**<br/>*(P0 账本)* | `docs/03` §5.1<br/>(`@architect`) | `FamilyHubDO` 的 `pending_d1_flush` 主键未包含 `device_id`，且在 5 分钟 `alarm()` 刷入 D1 并清空缓冲区后缺乏持久化去重基准，若客户端因超时重传旧批次或推送同 `step_index` 修正值，将导致 `window_ledger_live` 与 D1 `usage_rollups_daily` 重复累加。 | 已在 `FamilyHubDO` 内嵌 SQLite 新增 90 天 `ingested_events` 基准表，并将 `pending_d1_flush` 升级为 `PRIMARY KEY (device_id, event_id)` + `latest_*` / `delta_*` 净差值结构。**内存 SQLite 三态仿真复验零双计通过**。 |
| **QA-04**<br/>*(P1 密码学)* | `docs/03` §4.1–4.2 & `audit/03` §3.3–3.4<br/>(`@architect`, `@cf-privacy-auditor`) | ① `docs/03` 派生了 $K_{\text{sess}}$ 却未定义与 `device_pseudonym_key` 的衔接；② `peerActiveLeases` 为保护组内隐私省略了 `accountBlindId` 与 `startedAtMs`，但 `lease_hint` 未明确仅绑定公开信封字段导致同伴无法解密；③ `audit/03` Mermaid 图盐前缀 `'agy-fc-v1:'` 与正文 `'agy-fc-salt-v1:'` 差一个词；④ `Ed25519` 签名原文未显式纳入 `X-Agy-Device-Id`。 | 已明确定义 `device_pseudonym_key = HMAC-SHA256(K_sess, UTF8(device_id))`，建立全库 6 类 E2EE 字段精确 AAD 取值表，统一盐前缀 `'agy-fc-salt-v1:'` 与 7 行含 `<X-Agy-Device-Id>` 的 `Ed25519` 规范签名串。**Node 22 WebCrypto 端到端实测通过**。 |
| **QA-05**<br/>*(P1 运行时/排版)* | `README.md`, `docs/01..03`, `audit/02..03`<br/>(`@architect`, `@agy-auditor`, `@cf-privacy-auditor`) | ① Windows 11 下 `agy.exe` 真实默认安装路径 `%LOCALAPPDATA%\agy\bin\agy.exe` 未列为首选探测点，且 `ListConversations({})` 默认省略子会话特性与 MCP App `global` 页 `getHostCapabilities()` 门控需显式注明；② `docs/01` Mermaid 含裸 `<session>.db` 未闭合 HTML 标签及多处 `<br/>`；③ 金丝雀示例含非 `@example.com` 邮箱域名 / SSH 地址与未拼接 OAuth 前缀字面量，会误触自身 `check-oss-clean.mjs` 规则。 | 已补齐 `agy.exe` 三级路径探测、`ListConversations` 子会话联合枚举与 `getHostCapabilities()` 门控；清理全仓全部 Mermaid 块中的 HTML 标签与裸 `<`；统一替换示例为 `@example.com` 与运行期分段拼接令牌前缀。**自动化门禁复验 0 告警通过**。 |

---

## 第四章：终审自动化门禁复验矩阵与开源发布前提示

### 4.1 全量交付物终审状态清单

| 文件路径 | 归属角色 | Zero-PII & 开源门禁 | 链接与 Mermaid 语法 | 技术 / Schema / 数学一致性 | 终审状态 |
| :--- | :---: | :---: | :---: | :---: | :---: |
| [`README.md`](../README.md) | `architect` | ✅ 0 违规 | ✅ 全部有效 · 0 HTML 标签 | ✅ 架构图与 6 大亮点完全对齐 v2.1 | **PASS** |
| [`docs/01-整体可行性与风险合规审核报告.md`](../docs/01-整体可行性与风险合规审核报告.md) | `architect` | ✅ 0 违规 | ✅ 全部有效 · 0 HTML 标签 | ✅ 21 项裁决、5 大风险与 CF 算术精确 | **PASS** |
| [`docs/02-需求机制优化与Antigravity原生增强方案.md`](../docs/02-需求机制优化与Antigravity原生增强方案.md) | `architect` | ✅ 0 违规 | ✅ 全部有效 · 0 HTML 标签 | ✅ PRD v2.1 与 9 大原生增强无矛盾 | **PASS** |
| [`docs/03-功能构建蓝图与技术架构规格书.md`](../docs/03-功能构建蓝图与技术架构规格书.md) | `architect` | ✅ 0 违规 | ✅ 全部有效 · 0 HTML 标签 | ✅ `agy plugin validate --strict` / SQLite / WebCrypto 实测全绿 | **PASS** |
| [`audit/01-existing-docs-and-monitor-audit.md`](./01-existing-docs-and-monitor-audit.md) | `doc-auditor` | ✅ 0 违规 | ✅ 全部有效 | ✅ 1.0 源码与 2.0 草案底稿详实准确 | **PASS** |
| [`audit/02-antigravity-mechanisms-and-powertools-audit.md`](./02-antigravity-mechanisms-and-powertools-audit.md) | `agy-auditor` | ✅ 0 违规 | ✅ 全部有效 | ✅ 原生 RPC / Hooks / MCP App / CredMan 实测精确 | **PASS** |
| [`audit/03-cloudflare-domain-privacy-and-oss-audit.md`](./03-cloudflare-domain-privacy-and-oss-audit.md) | `cf-privacy-auditor` | ✅ 0 违规 | ✅ 全部有效 · 0 HTML 标签 | ✅ 双域名实测、容量建模与零知识密码学严密 | **PASS** |
| `audit/04-independent-verification-report.md` *(本文)* | `verifier` | ✅ 0 违规 | ✅ 全部有效 · 0 HTML 标签 | ✅ 独立实证复核闭环 | **PASS** |

### 4.2 面向后续编码实施（M1–M4）与公开 GitHub 推送的执行提示

1. **保持 `agy plugin validate --strict` 作为 M1 首日 CI 硬门禁**：编码建仓时直接落盘 [`docs/03` §1.2](../docs/03-功能构建蓝图与技术架构规格书.md#第一章monorepo-工程目录结构与-antigravity-原生清单规格) 已通过实机零告警验证的 `plugin.json`、`hooks.json` 与 `mcp_config.json`，切勿回退添加未知顶层字段或在 `hooks.json` 命令中硬编码 `${PLUGIN_ROOT}`。
2. **公开 GitHub 推送零私有域名暴露已闭环**：[`docs/01` §4.1](../docs/01-整体可行性与风险合规审核报告.md#第四章cloudflare-双域名实测裁定与免费额度数学证明)、[`docs/03` §5.5 附录 A](../docs/03-功能构建蓝图与技术架构规格书.md#第五章cloudflare-后端规格familyhubdo--d1--混合协议--双子域自托管部署指南) 与 [`audit/03` 第一章](./03-cloudflare-domain-privacy-and-oss-audit.md) 均已 100% 通用化为 `example.com` / `example.org` 中立示例域，维护者自有生产域名运维手册已物理隔离至 `.gitignore` 保护的本地私有目录中，无参数严格模式 `node ./scripts/check-oss-clean.mjs` 直接零告警放行。

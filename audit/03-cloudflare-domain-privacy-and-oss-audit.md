# `agy-family-control` 专项审计报告（03）：Cloudflare 双域名零冲突部署、免费额度精算、零知识隐私加密与 GitHub 开源合规审核

> 历史资料。本文保留当时的设计、版本和验收结果。当前操作、故障处理及下载入口请查阅[维护中的文档](../docs/README.md)。

- **审计角色**：`cf-privacy-auditor`
- **审计对象**：Windows 专属开源 Antigravity 家庭/小团队配额协同与合规切号插件 `agy-family-control`
- **审计基线**：
  1. 自托管 Cloudflare 多域名隔离架构（已承载既有站点的业务域 `primary-shop.example.org` 与净空专用域 `example.com`）及既有站点路由冲突核查；
  2. `agy-family-monitor` v0.4.0（1.0 现网代码库 `apps/worker`、`agent`、`crates/agy-usage-core`、`SECURITY.md`、`docs/PRIVACY.md`）；
  3. 《Agy Family Monitor 2.0 功能需求文档（账号级绑定、实时配额管控与合规切号方案）》；
  4. `agy-powertools` v2.20.0（`usage-sync`、`credential-vault`、`safety-monitor`）与 Cloudflare Workers / D1 / Durable Objects / Zero Trust Access 2026 官方生产最佳实践。
- **核心结论摘要**：
  1. **域名裁定**：当既有业务域名（`primary-shop.example.org`）根域与 `www` 已承载线上站点且占用了同源 `/api/*` 路由与会话 Cookie，而独立专用域名（`example.com`）在 Cloudflare 权威 NS 下全区 DNS 记录 **100% 净空（Clean Slate）** 时，强烈推荐以独立净空域 **`example.com`** 为承载主域，采用 **双独立子域（`agy.example.com` 面板 + `agy-api.example.com` 设备同步 API）+ 独立 Worker + 独立 D1 + SQLite Durable Object** 部署，实现与一切既有站点的物理级零冲突隔离。
  2. **容量裁定**：2.0 草案若直接按「10 秒强度上报 + 60 秒心跳 + D1 原始事件表实时 `SUM()` 聚合」落地，6 人家庭组每日 D1 读行数即达 **492.6 万行（逼近免费版 500 万行/天熔断线）**，50 人团队更会超限 **21 倍**；改用本文设计的 **「SQLite Durable Object（WebSocket Hibernation 20:1 计费折算）+ 状态差分抑制 + D1 小时/日预聚合卷表（Rollup）」**（或纯 HTTP 捎带脉冲备选架构）后，6 人家庭组每日资源消耗压降至免费额度的 **0.06%～0.66%**，50 人团队亦仅占 **0.55%～5.50%**，100% 稳居 Cloudflare Free Tier 之内。
  3. **隐私与安全裁定**：检出 1.0 代码与 2.0 草案共 **5 项关键隐私/安全隐患**（D1 明文存储成员邮箱、服务端持盐计算邮箱哈希、无盐 IP 哈希可被彩虹表秒破、`SYSTEM` 服务 + `WFP` 驱动级断网引发杀软报毒与死锁风险、开源代码硬编码维护者私人域名）。本文给出 **12 类绝对禁传黑名单、基于本机 `Family Passkey`（DPAPI 保护，永不出境）的 `HKDF + HMAC-SHA256` 盲化索引与 `AES-256-GCM` 端到端加密（E2EE）架构、`Ed25519` 非对称请求签名 + 防重放机制**，以及 GitHub 开源零私有配置解耦与 Google ToS 合规红线清单。

---

## 第一章：双域名选型（既有业务域 `primary-shop.example.org` vs 净空域 `example.com`）与零冲突挂载方案

### 1.1 既有项目与双域名占用隔离对比

通过对多站点 Cloudflare Worker 工程配置、权威 DNS（DoH）及 HTTPS 边缘响应头安全边界分析，得出两类域名的隔离台账：

| 核查维度 | 其他独立多区域 Web 站点拓扑 | `primary-shop.example.org`（已承载业务站点的域名） | `example.com`（独立净空专用域名） |
| :--- | :--- | :--- | :--- |
| **域名归属与权威 NS** | 运行于独立外部域名体系，含跨 Zone 自定义路由 | 已托管于 Cloudflare 权威 NS | 已托管于同一 Cloudflare 账号权威 NS |
| **根域 `@` 与 `www` 占用** | 承载主站 Worker 与静态分流子域 | **已占用（活跃生产站点）**：`@` 与 `www` 均已开启 Cloudflare 代理（`HTTP 200 OK`）承载线上业务应用 | **100% 净空（`NODATA`）**：根域 `@` 与 `www` 均无 `A` / `AAAA` / `CNAME` 记录 |
| **功能子域占用（`agy` / `api` / `monitor` / `staging` / `quota`）** | 已占用 `staging`、`cdn`、`origin` 等子域 | 当前未创建 `agy`、`agy-api` 子域，但共享父域边界 | **全部未占用（`NODATA`）**，全区无任何子域历史包袱 |
| **API 路由与会话 Cookie** | 占用 `/api/*`、`/admin*` 及 `__Host-` / `__Secure-` 同源 Cookie | **存在直接冲突点**：既有前端已在根域调用同源 `/api/*` 并携带后台会话 Cookie | **无任何路由与 Cookie** |
| **邮件路由（MX / SPF / DKIM / Catch-all）** | 已开启 Email Routing Catch-all 投递至既有 Worker | 根域无 `MX`、无 `TXT` 记录 | 根域无 `MX`、无 `TXT`、无邮件路由占用 |
| **安全头 / CSP / RUM / NEL** | 放行边缘统计脚本与业务媒体策略 | 已启用基础安全头与 `NEL` 报告 | 尚未配置业务级安全头，可按零信任后台标准从零定制最严策略 |

> [!WARNING]
> **关键防撞车发现**：
> 1. 严禁复用其他既有业务项目的 Worker 或在其 `wrangler.jsonc` 中混挂路由（改动既有生产 Worker 路由极易影响既有主站流量）。
> 2. **已承载业务站点的根域（`primary-shop.example.org`）绝不可采用路径挂载**（如 `primary-shop.example.org/agy/*` 或共用 `/api/*`），否则将立即引发路由覆盖、Cookie 污染与鉴权拦截事故。

---

### 1.2 推荐挂载方案：首选独立净空域 `example.com` + 双子域职责分离

基于零冲突、零信任安全边界与后续运维清晰度，给出如下三级优先级裁定：

#### 首选方案（强烈推荐）：独占净空主域 `example.com` 双子域挂载

当拥有已完成 Cloudflare NS 接入且处于 **100% 空白状态** 的独立域名（以 `example.com` 为例）时，将其作为 `agy-family-control` 的专属基础设施 Zone 是工程上的最优解：

```mermaid
flowchart LR
    subgraph ClientSide["Windows 客户端 & 成员浏览器"]
        Browser["家庭成员 / 管理员浏览器"]
        Plugin["Antigravity 插件 (Hooks / MCP Server)"]
    end

    subgraph CFEdge["Cloudflare Edge (Zone: example.com)"]
        SubUI["agy.example.com · Web 管理与成员仪表盘"]
        SubAPI["agy-api.example.com · 设备遥测同步与配额协同信道"]
        Access["Cloudflare Access · 边缘强制 OTP / Google OIDC 登录"]
        WAF["WAF & Native Rate Limiting · 无交互式 HTML 重定向"]
    end

    subgraph Backend["独立隔离后端资源 (零共享状态)"]
        Worker["独立 Worker: agy-family-control · Host 路由强隔离中间件"]
        DO["SQLite Durable Object · FamilyHubDO (WebSocket Hibernation)"]
        D1[("独立 D1 数据库 · agy-family-control-db")]
    end

    Browser -->|"HTTPS 浏览"| SubUI --> Access -->|"注入 Cf-Access-Jwt-Assertion"| Worker
    Plugin -->|"HTTPS / WSS + Ed25519 签名"| SubAPI --> WAF --> Worker
    Worker <-->|"RPC / WebSocket 升级"| DO
    Worker <-->|"预聚合查询 / 鉴权"| D1
    DO -->|"5 分钟合并刷盘"| D1
```

1. **`agy.example.com`（人机交互 Web 面板子域名）**：
   - 在 Cloudflare Zero Trust → Access → Applications 创建 Self-Hosted 应用，保护范围直接设为整个主机名 `agy.example.com/*`。
   - 仅放行面板静态资源（Workers Static Assets）与 `/api/v1/dashboard/*`；Worker 代码检查 `Host === 'agy.example.com'`，校验边缘签发的 `Cf-Access-Jwt-Assertion`（或自托管高熵管理员令牌），未授权请求一律返回 `401`。
2. **`agy-api.example.com`（插件后台同步与 WebSocket 协同子域名）**：
   - **不绑定交互式 Cloudflare Access 浏览器登录策略**（避免插件后台进程同步时被 `302` 重定向至 HTML 登录页导致解析失败或凭据外泄；客户端 HTTP 库强制关闭自动重定向 `redirect: 'error'`）。
   - Worker 入口执行**严格主机名分流（Host-header Isolation）**：当 `Host === 'agy-api.example.com'` 时，**仅暴露** `/api/v1/agent/*` 与 `/api/v1/sync/*`，对一切静态页面与 `/api/v1/dashboard/*` 请求直接返回 `404`，彻底杜绝攻击者绕过 `agy.example.com` 的鉴权从 API 域名偷访管理接口！
3. **根域防御性封口**：专用 `example.com` 根域保持无 `A`/`AAAA` Web 解析，建议补一条防伪造邮件的空 SPF 与拒绝型 DMARC 记录（`TXT @ "v=spf1 -all"`、`TXT _dmarc "v=DMARC1; p=reject; sp=reject; adkim=s; aspf=s;"`），防止他人冒用该域名发钓鱼邮件。

#### 次选兼容方案（仅当无独立空闲主域时）：既有域名下划分两个全新独立子域挂载

若自托管者仅有一个已在根域运行站点的域名（如 `primary-shop.example.org`），必须在子域层级划分两个全新独立子域：`family-quota.primary-shop.example.org`（面板）+ `family-quota-api.primary-shop.example.org`（设备 API），并绑定至**全新的独立 Worker 与独立 D1**。
- **前提约束**：必须核查根域既有站点在签发会话 Cookie 时**未设置宽泛的 `Domain=.primary-shop.example.org` 属性**（仅默认 host-only Cookie），且 Zone 级 WAF / 缓存规则不会误伤 `family-quota-api` 的 WebSocket 升级与 JSON `POST` 请求。
- **严禁事项**：任何情况下都**绝对禁止**使用路径挂载（如 `primary-shop.example.org/family-quota/*`）。

---

### 1.3 为什么「独立主域/子域名 + 独立 Worker + 独立 D1」全面优于「路径挂载」

从安全工程与运维可靠性六个维度对比，「独立子域名（优先独立净空 Zone `example.com`）+ 独立 Worker + 独立 D1」相比路径挂载具有压倒性优势：

| 评估维度 | 路径挂载（如 `primary-shop.example.org/agy/*`）的致命缺陷 | 独立子域名（`agy.example.com` + `agy-api.example.com`）的工程优势 |
| :--- | :--- | :--- |
| **1. Cookie 作用域与防篡改** | 浏览器 Cookie 同源策略**不区分端口，且 `Path` 属性不构成安全边界**（同域下任意页面可通过 iframe/XSS 读写其他路径 Cookie）；极易与主站会话 Cookie 互相污染或遭受 Cookie Tossing 攻击。 | 可启用浏览器最高安全等级的 **`__Host-` 前缀 Cookie**（强制 `Secure; Path=/; HttpOnly; SameSite=Lax` 且禁止 `Domain` 属性），与所有其他站点/子域实现物理级浏览器存储隔离（`localStorage` / `IndexedDB` E2EE 密钥库同样按 Origin 完全隔离！）。 |
| **2. CORS 与跨站请求伪造（CSRF）** | 若 API 挂在其他路径或共用 `/api/*`，需复杂路径前缀切分，且主站任一前端脚本均可同源直接发起请求。 | 面板前后端在 `agy.example.com` 100% 同源，**零 CORS 暴露（无需返回任何 `Access-Control-Allow-Origin`）**；设备端 `agy-api.example.com` 仅面向本地非浏览器插件进程，可直接**硬拒绝一切携带 `Origin` 或 `Sec-Fetch-Mode: cors/navigate` 的浏览器跨站写请求**。 |
| **3. CSP（内容安全策略）与边缘注入** | 主站通常需要放宽 WebGL/Three.js、图片源或 Cloudflare Web Analytics RUM 注入脚本（`static.cloudflareinsights.com`）；共用域名/Zone 会迫使高安全隐私面板继承宽松 CSP 与第三方统计信标。 | 独立 Zone `example.com` 可**彻底关闭 Web Analytics RUM 与 NEL 边缘注入**，并下发零外部源的锁死级 CSP：`default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; font-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'`。 |
| **4. Cloudflare Access 零信任粒度** | 路径级 Access 策略维护极度脆弱，一旦漏配子路径即导致未授权裸奔，配宽了又会误拦主站公共静态资源或买家接口。 | `agy.example.com/*` 整域一键置于 Access 零信任网关之后，未登录请求在边缘直接拦截，连 Worker 静态资源都不触达；`agy-api` 独立走 `Ed25519` 机器验签，职责泾渭分明。 |
| **5. 故障爆炸半径与额度隔离** | 共用 Worker 或共用 D1 时，一次数据库迁移失误、慢查询锁表或代码回归即可拖垮线上主站；`wrangler deploy` 还可能误覆盖现有路由。 | 独立 `wrangler.jsonc` Custom Domains + 独立 Worker + 独立 D1：代码发版、回滚（`wrangler rollback`）、D1 Time Travel 恢复或极端情况下的免费额度限流，爆炸半径 100% 封闭在插件内部，对既有网站**零扰动**。 |
| **6. GitHub 开源自托管同构性** | 路径挂载需要在前端构建（Vite `base`）、Hono 路由前缀、Access JWT 路径上维护大量特殊分支，开源用户极易踩坑。 | 与开源社区用户的一键自建架构（`agy.<user-domain>` + `agy-api.<user-domain>`）100% 同构，同一套构建产物零修改通吃所有环境。 |

---

## 第二章：Cloudflare 后端架构选型、免费额度容量精算与实时协同机制

### 2.1 存储与协调组件选型对比（Workers + D1 vs KV vs SQLite Durable Objects）

先根据 Cloudflare 官方 2026 年 **Workers Free（免费计划）** 硬性配额红线，甄别各组件的真实适用边界：

| Cloudflare 资源（Free Tier） | 每日/账户免费硬上限 | 关键计费与技术陷阱甄别 | 在 `agy-family-control` 中的角色裁定 |
| :--- | :--- | :--- | :--- |
| **Cloudflare Workers** | **100,000 次请求 / 天**<br/>每次调用 **10 ms CPU 时间** | 1. **Workers Static Assets**（未命中 `run_worker_first` 的 HTML/JS/CSS 静态资源）**完全免费且不计入 10 万次限额**。<br/>2. 等待 D1 / DO I/O 的挂起时间**不计入** 10 ms CPU 时间。<br/>3. 免费账户全局最多 **5 个 Cron Triggers**！ | **核心入口层**：承载静态面板资产、Access JWT 校验、Ed25519 验签与路由分发。**严禁滥用账户级 Cron Triggers**（改用 DO `alarm()` 实现零 Cron 占用）。 |
| **Workers KV** | 读 100,000 次/天<br/>**写仅 1,000 次/天！**<br/>单 Key 限写 1 次/秒 | **高频状态陷阱**：免费版全账号每天仅允许 1,000 次写入（6 台设备每分钟写 1 次心跳，不到 3 小时即耗尽全天额度！），且为最终一致性（最高 60 秒延迟），无法做防重放 Nonce 或防撞车互斥锁。 | **明确弃用（不用 KV）**：不引入 KV 绑定，既简化部署步骤，又彻底避开 1,000 次/天写限额瓶颈。 |
| **Cloudflare D1** | 读 **5,000,000 行 / 天**<br/>写 **100,000 行 / 天**<br/>单库 500 MB（总 5 GB） | **读写放大陷阱（1.0 实测隐患）**：<br/>① D1 按 **SQLite 实际扫描的索引/表行数**计 `rows_read`（非返回行数）！若像 1.0 一样每次打开仪表盘直接 `SUM(usage_events)` 扫描整月数万条原始明细，几十次刷新就会打爆 500 万行读限额。<br/>② 每插入 1 条带 $K$ 个二级索引的表记录，计 **$1 + K$ 行写入**！ | **持久化账本与预聚合层**：仅存储低频元数据（成员盲化名册、设备公钥、配额策略）、经合并刷盘的事件批次，以及**小时/日预聚合卷表（Rollup Tables）**。 |
| **Durable Objects (SQLite-backed)** | **100,000 次请求 / 天**<br/>**13,000 GB-s / 天**<br/>5 GB SQLite 存储 | **免费版王牌利器**：<br/>① `new_sqlite_classes` 已向 Free Plan 全面开放；内置同步 SQLite（`ctx.storage.sql.exec`）无 D1 每日 10 万行写硬顶。<br/>② 开启 **WebSocket Hibernation（休眠）** 后：空闲连接 **0 GB-s 消耗**；客户端上行 WS 消息享受 **20:1 计费折算（20 条消息仅算 1 次请求）**；服务端下行广播与自动 Ping/Pong **0 请求计费**！ | **强烈推荐作为实时协调核（`FamilyHubDO`）**：每个家庭组/团队路由至唯一确定性实例（`getByName(familyId)`），在内存 + 内嵌 SQLite 中完成毫秒级配额汇总、`/goal` & `/swarm` 占用锁广播、防重放 Nonce 校验，并每 5 分钟通过 `alarm()` 批量压缩刷入 D1。 |
| **Workers Rate Limiting Binding** | **免费开放（0 额外费用）** | 数据中心本地内存级限速（支持 `10s` 或 `60s` 窗口），零 D1 写入开销！ | **边缘防刷层**：直接替代 1.0 中每次注册都读写 D1 `enrollment_rate_limits` 表的高开销做法。 |

---

### 2.2 免费额度容量精算：1.0/朴素 2.0 vs 优化架构对比

为了严谨验证能否 **100% 稳居 Cloudflare Free Tier 免费额度内**，我们设定两个高压力真实基准场景进行逐项数学精算：

- **场景 A（家庭组高频重度使用 · 6 人 / 6 台设备）**：
  - 每人每天 **6 小时活跃 AI 编程** + **6 小时 IDE 打开挂机** + **12 小时关机或切入个人非家庭号（Bypass 静默）**；
  - 每人每天产生 **150 个推理 Step**（全组日产 900 Steps，30 天累计 27,000 条原始 Step）；
  - 全组每天打开/刷新面板 **60 次**。
- **场景 B（开源用户自建小团队 · 50 人 / 50 台设备）**：
  - 每人每天 **4 小时高频 AI 交互** + **4 小时挂机** + **16 小时下班离线**；
  - 每人每天产生 **120 个推理 Step**（全队日产 6,000 Steps，30 天累计 180,000 条原始 Step）；
  - 全队每天打开/刷新面板 **200 次**。

#### 三种架构方案的每日资源消耗精算对比表

| 架构方案 | 适用场景 | Worker HTTP 请求 / 天<br/>*(免费上限: 100,000)* | DO 计费请求 / 天<br/>*(免费上限: 100,000)* | DO 计算时长 GB-s / 天<br/>*(免费上限: 13,000)* | D1 读取行数 / 天<br/>*(免费上限: 5,000,000)* | D1 写入行数 / 天<br/>*(免费上限: 100,000)* | Free Tier 达标判定 |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **方案 0：朴素 2.0 轮询直写 D1**<br/>*(活跃 10s 强度上报 + 60s 心跳 + 60s 拉告警 + 面板直扫原始表)* | 场景 A (6 人) | 22,350 *(22.4%)* | 0 | 0 | **4,926,150 *(98.5% 危!)*** | **73,620 *(73.6% 危!)*** | **高危临界（月末必爆读限额）** |
| **方案 0：朴素 2.0 轮询直写 D1** | 场景 B (50 人) | **124,000 *(124% 爆!)*** | 0 | 0 | **108,369,000 *(2167% 爆!)*** | **414,000 *(414% 爆!)*** | **彻底熔断不可用** |
| **方案 1：纯 Workers + D1 预聚合卷表**<br/>*(零 DO 极简模式：单接口捎带脉冲 + 状态差分抑制 + 日/时卷表)* | 场景 A (6 人) | **1,416 *(1.42%)*** | 0 | 0 | **15,888 *(0.32%)*** | **3,528 *(3.53%)*** | **100% 充裕通过** |
| **方案 1：纯 Workers + D1 预聚合卷表** | 场景 B (50 人) | **7,600 *(7.60%)*** | 0 | 0 | **325,600 *(6.51%)*** | **24,800 *(24.80%)*** | **100% 稳健通过** |
| **方案 2（推荐标准版）：Workers + SQLite DO (WS 休眠) + D1 归档**<br/>*(WS 20:1 消息折算 + 5m `alarm` 合并写 D1 + HTTP 自动降级)* | **场景 A (6 人)** | **138 *(0.14%)*** | **656 *(0.66%)*** | **1.94 *(0.015%)*** | **3,260 *(0.065%)*** | **660 *(0.66%)*** | **极致充裕（余量 > 99%！）** |
| **方案 2（推荐标准版）：Workers + SQLite DO (WS 休眠) + D1 归档** | **场景 B (50 人)** | **550 *(0.55%)*** | **2,123 *(2.12%)*** | **7.40 *(0.057%)*** | **62,500 *(1.25%)*** | **5,500 *(5.50%)*** | **极致充裕（余量 > 94%！）** |

> [!TIP]
> **为什么方案 2 能把 D1 读写和请求数压低两个数量级？四大核心抑爆策略：**
> 1. **收发合一捎带脉冲与 WebSocket Hibernation**：废除 1.0 中分离的 `/heartbeat`、`/events`、`/alerts` 三个轮询接口。在线活跃会话复用单条休眠态 WebSocket（断网或企业代理阻断 WS 时自动退化为单一 `POST /api/v1/sync/pulse` 捎带接口：一次上行同时携带增量用量 + 额度采样 + 锁续租，一次下行同时带回最新家庭池余量 + 协同锁表 + 临时提额批复）。借助 `ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"))`，保活帧在 Cloudflare 边缘直接回复，**甚至不唤醒 DO 实例（0 请求、0 CPU）**。
> 2. **基于 Antigravity 生命周期的事件驱动退避（零空转轮询）**：
>    - 处于 `Non-Family Bypass`（个人非家庭号）或 Antigravity 未运行时：**物理静默（0 请求/小时）**；
>    - IDE 打开但无活跃对话时：心跳退避至 **10～15 分钟/次**（或完全挂起于休眠 WebSocket）；
>    - 仅在 Hook 捕获 `SessionStart` / `PreInvocation` / `Stop`（`fullyIdle: true`）或文件增量变化时触发上报（活跃流式输出期间本地节流合并为 **15～30 秒/帧**）。
> 3. **严格状态差分抑制（State-Diff Write Suppression）**：
>    - 官方 `/usage` 四桶 `remaining_ppm` 未发生变化时，**绝不执行 D1 `device_quota` 写入**；
>    - `devices.last_seen_at_ms` 实时态保存在 `FamilyHubDO` 内存/SQLite 中，仅在跨过 **15 分钟阈值** 或 `alarm()` 刷盘时才低频落一次 D1。
> 4. **回合级合并（Turn Compaction）与 D1 预聚合卷表（`usage_rollups_daily`）**：
>    - `FamilyHubDO` 每 5 分钟通过 `alarm()` 将高频 Step 合并刷入 D1，并原子 `UPSERT` 更新按 `(day_key, account_blind_id, bucket_id)` 聚合的 `usage_rollups_daily` 表（同时精简二级索引至最多 2 个，消除索引写放大）。
>    - 仪表盘查询 30 天趋势、成员排行与模型分布时**只读 `usage_rollups_daily`（6 人 30 天仅 ≤ 720 行）**，彻底消灭百万行原始表全表扫描！仅在管理员点开「单日明细对账」分页（`LIMIT 25`）时才按主键/复合索引点查 `usage_events`。

---

### 2.3 配额预警推送与协同锁/防撞车机制（`/goal` 与 `/swarm` 护航设计）

在家庭共享账号或共享家庭池场景下，最痛的冲突有两种：**① 成员 A 正在跑通宵 `/goal` 或多代理 `/swarm` 重任务，成员 B 不知情并发启动另一个 `/swarm` 瞬间打穿 5 小时共享池**；**② 两人共用同一个家庭主号时，一人切号或重登导致另一人的长任务出现 `401` / 额度断流**。

利用 `FamilyHubDO` 单线程强一致状态机 + Antigravity 原生 Lifecycle Hooks，设计如下 **「零死锁租约协同锁（Lease-Based Activity Beacon）+ 四级配额护栏下发协议」**：

#### 1. 协同占用广播与防撞车软锁（Collaborative Occupancy Lock）

- **数据结构（存于 `FamilyHubDO` 内嵌 SQLite 表 `active_leases`）**：
  - `lease_id`（随机 UUID）
  - `account_blind_id`（当前占用的家庭账号盲化 ID）
  - `device_id`（持有设备随机 UUID）
  - `workload_kind`：`'interactive'`（普通对话） | `'heavy_goal'`（`/goal` 长程任务） | `'heavy_swarm'`（`/swarm` 多代理并发）
  - `target_bucket`：`'gemini-5h'` | `'3p-5h'` | `'argon-5h'`
  - `est_burn_ppm_per_min`（当前瞬时消耗速率，整数 PPM/分钟）
  - `started_at_ms`、`lease_expires_at_ms`（**强制短租约 TTL = 180 秒**，绝不使用无过期时间的永久锁！）
  - `e2ee_hint_blob`（可选 E2EE 加密备注，客户端解密后可见如「哥哥正在跑单元测试修复，预计 20 分钟」）
- **完整协同生命周期**：
  1. **启动预检与上锁（`PreInvocation` / `PreToolUse` / `SessionStart` Hook）**：当某成员触发重型调用（如 `/goal`、`/swarm` 或 `PreToolUse` 捕获 `swarm|invoke_subagent|run_workflow` 高并发扇出）时，本地插件先读取本地缓存的最新家庭状态（或以 800ms 超时向 `FamilyHubDO` 发 `ACQUIRE_WORKLOAD_LEASE`）：
     - 若检测到**同一 `account_blind_id` 或同一共享桶已有他人持有 `heavy_goal` / `heavy_swarm` 活跃租约**，或者当前共享池 5H 剩余额度 `< 25%`：Hook 在本地弹出温和确认提示（或拦截重型任务并建议切至个人备用号 / 降级轻量模型），防止无意撞车！
     - 确认启动后，`FamilyHubDO` 写入 180 秒租约，并**立即通过休眠 WebSocket 向全组在线设备毫秒级广播 `LEASE_UPDATED` 事件**（0 计费下行广播）。
  2. **面板与侧边栏「占用中 / 勿切号」醒目指示**：其他家庭成员的 Antigravity MCP 侧边栏与切号向导实时亮起琥珀色徽标：**`[共享池高负载运行中 · /swarm 占用 · 请勿抢切该账号]`**。
  3. **续租与崩溃自愈（Zero-Deadlock Guarantee）**：运行期间客户端每 60 秒随脉冲续租一次；在 `Stop` Hook 触发时主动发 `RELEASE_WORKLOAD_LEASE` 秒级释放；若电脑蓝屏、断网或进程崩溃，180 秒到期后由 `FamilyHubDO` 的 `alarm()` 自动清理过期租约并广播解封，**绝不出现死锁卡死全家的情况**。

#### 2. 家庭池配额软硬阈值下发与本地闭环执行（Policy Version Vector）

- **策略快照增量下发**：管理员在 Web 后台配置的「6 选 N 授权状态（`authorized` / `restricted`）」、「个人各桶保底配额 `allocated_ppm` + 弹性借用上限 `burst_max_ppm`」以及「临时提额批单 `quota_override_grants`」，统一汇总为一个带单调递增版本号 `policy_revision` 的紧凑 JSON 快照。
- **三级渐进式执行（100% 用户态温和拦截，拒绝粗暴断网杀进程）**：
  - **80% 软预警（Advisory）**：侧边栏黄灯 + 非抢占式 Windows Toast 提醒剩余额度与重置倒计时；若检测到当前会话单步 `input + cache_read > 150,000 tokens` 且缓存命中率低，智能提示使用 `/compact` 或新开对话省流。
  - **95% 冲刺保护（Sprint Guard）**：在 `PreInvocation` Hook 通过 `metadata.user_markdown` 注入零上下文污染的 UI 强预警（并在 `PreToolUse` 拦截高消耗 `swarm` 扇出或引导降级轻量模型），但**允许正在收尾的当前对话继续完成保存**，避免工作半途而废。
  - **100% 配额耗尽 / `restricted` 未授权家庭账号（Local Hook Circuit-Breaker）**：本地 `PreInvocation` Hook 直接以 `exit 0` 返回结构化阻断响应（`terminationBehavior: "terminate"` + `errorMessage`；IDE 窗口、已写代码、终端和 Git 毫发无损！），并在 MCP 面板提供三大一键出口：① **合规切换至个人非家庭账号（切换后 0 秒自动进入 Bypass 直通放行）**；② **一键发送临时提额申请**（管理员在网页点批准后，`FamilyHubDO` 通过 WS `<100ms` 推送新 `policy_revision` 即刻解封）；③ **查看精确重置倒计时**（到达 `reset_at_ms` 本地与云端自动解锁）。
- **未装插件「幽灵偷用」服务端兜底抓鬼（Shadow Drain Detection）**：继承并强化 1.0 对账逻辑——当 `FamilyHubDO` 观测到官方共享池 `remaining_ppm` 在 5 分钟内下跌超过阈值（如 `≥ 15,000 ppm` 即 1.5%），而同期所有在线 `authorized` 客户端上报的等效消耗总和接近 0（差距 `> 30%` 且绝对缺口超阈值）时，无需知道偷用者是谁，即可在 2 分钟内向管理员推送 **`[未受控设备/未授权家庭组账号正在消耗共享池]`** 告警！

---

## 第三章：隐私保护红线与零知识加密架构审核（重中之重）

### 3.1 既有 1.0 代码与 2.0 需求草案的五大隐私/安全漏洞审计发现

在深入源码审计 `agy-family-monitor` v0.4.0、`agy-powertools` v2.20.0 与 2.0 需求文档后，识别出以下 **5 项必须在 `agy-family-control` 中彻底根治的隐私与架构隐患**：

| 编号 | 隐患来源位置 | 具体漏洞描述与攻击面分析 | `agy-family-control` 根治方案 |
| :--- | :--- | :--- | :--- |
| **V-01** | 1.0 `0001_initial.sql:2`<br/>`members.email` | **D1 明文存储全体家庭成员 Google 邮箱与真实昵称**：一旦 D1 备份文件或数据库泄露，全部家庭成员邮箱明文直接暴露。 | D1 **彻底废除明文 `email` 列**！改为客户端盲化 `account_blind_id` + 服务端独立 Pepper 的 `access_auth_hash` + `AES-256-GCM` 端到端加密昵称/备注。 |
| **V-02** | 2.0 FRD `§3.1 / §4.1`<br/>服务端计算 `HMAC(family_salt, email)` 且存 `email_masked` | **伪脱敏隐患**：管理员向服务端提交明文邮箱、服务端持 `family_salt` 并存 `al***@example.com`；攻击者拿到服务端环境变量 + D1 后，结合首字母掩码可在毫秒级暴力字典还原真实邮箱！ | **零知识客户端派生**：盐与密钥由仅存本机 DPAPI 的 `Family Passkey` 派生，**明文邮箱与半掩码邮箱永不发往服务端**。 |
| **V-03** | 1.0 `apps/worker/src/agent.ts:15-16`<br/>`hash(IP + ":" + minute)` | **无盐 SHA-256 哈希公网 IPv4 可被秒级逆向**：全网 IPv4 仅 $2^{32}$（约 42.9 亿）个地址，配合已知分钟时间戳，普通显卡可在 `<0.1 秒` 内枚举还原客户端真实公网 IP！ | 改用 Cloudflare 原生内存级 **Rate Limiting Binding**（D1 零 IP 落盘）；任何临时风控桶强制使用 `HMAC-SHA256(env.EPHEMERAL_RL_SECRET, ip)`，且配置 `invocation_logs: false`。 |
| **V-04** | `agy-powertools` `lib/usage-sync.mjs:167,262-291` | **本地同步模型不可直接照搬上云**：`usage-sync` 在 `privacyMode=false` 时会保留 `projectName`、`projectPath`、`accountEmail`、`os.hostname()` 与原始 `error` 报错文本（报错中常含文件路径或密钥片段）。 | 云同步协议采用**编译期闭合白名单 Schema**，物理剔除项目名、路径、主机名、邮箱与自由文本报错字段，连可选开关都不留。 |
| **V-05** | 2.0 FRD `§3.5 / §3.6`<br/>`NT AUTHORITY\SYSTEM` 服务 + `WFP` 驱动级断网 + Fail-Closed 租约 | **高危安全反模式与开源信任灾难**：未商业EV签名的开源程序注册 `SYSTEM` 服务并操控 Windows Filtering Platform 拦截其他进程网络，极易触发 Windows Defender / EDR 木马查杀；且一旦托盘崩溃触发 Fail-Closed，会导致用户连私人账号都被永久断网锁死！ | **砍掉 `SYSTEM` 服务与 `WFP` 断网劫持**！全部运行在当前登录用户态（无管理员提权），通过 Antigravity 官方 `hooks.json` 实现温和阻断，辅以服务端「幽灵偷用抓鬼告警」闭环。 |

---

### 3.2 绝对禁止出境/上传的 12 类黑名单红线（Zero-Exfiltration Denylist）

`agy-family-control` 必须在架构、代码类型系统与 CI 测试三层同时锁死以下 **12 类绝对禁传红线**——任何一类字节出现在网络请求载荷、URL 参数、HTTP 请求头或云端存储中，均视为 P0 级隐私事故：

| 序号 | 严禁出境的数据类别 | 具体禁止字段 / 数据源举例 | 工程级硬拦截防线 |
| :---: | :--- | :--- | :--- |
| **1** | **Prompt 与用户输入正文** | `USER_INPUT`、聊天提问、Slash 命令参数、引用选区内容 | 解析器逐行流式读取 JSONL 时仅反序列化 `type`、`status`、`step_index`、`model` 与 `usage` 数值节点，**正文节点在本地内存中都不保留（Zero-Retention Parsing）**。 |
| **2** | **AI 回复与思考链正文** | `PLANNER_RESPONSE` 文本、`thinking`/`reasoning` 推理原文、Tool Call 入参与返回结果 | 同上，严禁解析或缓存任何非数值元数据字段。 |
| **3** | **代码片段、Diff 与报错原文** | 编辑器文件内容、终端输出、API `error` / `retryErrors` 原始报错字符串 | 错误状态仅允许上报固定枚举码（如 `'ok' \| 'rate_limited_429' \| 'network_err'`），**严禁上传任意自由文本错误消息**（防止堆栈夹带路径与环境变量）。 |
| **4** | **工作区目录名与文件路径** | `projectName`、`projectPath`、`cwd`、打开的文件名、`brain/<id>` 绝对路径 | 上传 Schema 无任何路径/项目字段；本地日志报错统一擦除路径（仅打错误枚举代码）。 |
| **5** | **Git 仓库身份与历史** | `.git/config` 远程 URL、分支名、Commit SHA / Message、Git `user.email` | 插件完全不扫描任何业务工作区目录与 `.git` 目录。 |
| **6** | **Google 原始邮箱及掩码明文** | `alice@example.com`、甚至半脱敏 `al***@example.com` | 仅在客户端本地内存中归一化后立即计算不可逆盲化哈希，随后 `Buffer.fill(0)` 清零内存，绝不外发。 |
| **7** | **OAuth 凭据与会话令牌** | `gemini:antigravity` 中的 `refresh_token`、`access_token`、`id_token`、`jetski-standalone-oauth-token`、CSRF Token | 身份探针只读提取邮箱做本地 HMAC 比对后立即清零缓冲区；**绝不上传、不跨机同步任何凭据**。 |
| **8** | **Cookie 与 WebView 会话态** | Chromium/Electron Cookies、`Local Storage`、`CF_Authorization` | 插件同步信道完全独立于浏览器 Cookie 容器，不读取任何浏览器/IDE Cookie 库。 |
| **9** | **Windows 用户名、主机名与硬件指纹** | `%USERNAME%`、`C:\Users\<name>`、`COMPUTERNAME`、`os.hostname()`、MAC 地址、主板/磁盘序列号、`MachineGuid` | 设备标识仅采用绑定时随机生成的 `UUIDv4` + `Ed25519` 密钥对；默认设备标签固定为通用占位（如 `"Windows-PC"`，用户自定义备注经 E2EE 加密后才上传）。 |
| **10** | **客户端真实 IP 与地理位置日志** | `CF-Connecting-IP` 明文落库、Workers `invocation_logs` 自动采集的 IP 与城市定位 | `wrangler.jsonc` 强制声明 `"invocation_logs": false`；D1 数据库不设任何 IP 或地区字段；Worker 结构化日志严禁打印请求头。 |
| **11** | **原始会话 ID（`session_id` / `conversation_id`）** | 本地 `.gemini/antigravity/brain/<uuid>` 的原始 UUID | 必须经设备专属密钥做带域分离前缀的 `HMAC-SHA256` 转换后才允许进入本地上传队列，防跨库关联。 |
| **12** | **私人非家庭账号（Bypass Mode）期间的一切活动与作息状态** | 成员切换到个人号、学校号、公司号后的模型调用、Token 数、在线活跃度、切号频率，**以及 2.0 草案中的 `active_account_mode = 'non_family_bypass'` 状态标签** | 本地探针一旦判定当前激活邮箱不在受管家庭列表内，**立即断开家庭组同步连接并彻底停摆采集**——严禁向服务端上报 `"non_family_bypass"` 在线心跳（使其在服务端视角与“电脑关机/未打开 IDE”完全不可区分，杜绝窥探家庭成员个人私人作息！）。 |

> [!IMPORTANT]
> **金丝雀自动化防泄漏测试门禁（Canary Regression Gate）**：
> 测试套件必须构造包含高敏金丝雀特征（如 `USER_CANARY_PROMPT_SECRET`、`'ya29' + '.FAKE_OAUTH_TOKEN'`、`'1//' + '0FAKE_REFRESH'`、`C:\Users\<secret-user>\PrivateRepo`、`alice.personal@example.com`、`ssh://git@example.com/private/repo.git`）的合成 `transcript_full.jsonl` 与报错日志，跑完完整采集 → 入队 → 序列化 → 审计日志落盘全链路后，断言所有外发字节流与本地 `outbound-audit.jsonl` 中**零子串命中、零 Base64 变形命中**，且双端启用严格闭合模式（`#[serde(deny_unknown_fields)]` / `z.strictObject()`）。

---

### 3.3 分层零知识密码学模型设计（脱敏盲化 + 客户端 E2EE 端到端加密）

为达到**「即使 Cloudflare D1 数据库被整库拖库、或者开源用户使用第三方托管的共享 Worker，攻击者与服务器运维者也无法获知任何家庭成员身份、邮箱、设备归属与模型使用隐私」**的零知识安全级别，设计三层隐私密码学架构：

```mermaid
flowchart TD
    subgraph LocalPC["Windows 客户端本机 (信任域内 · CurrentUser DPAPI 保护)"]
        Passkey["家庭共享口令 Family Passkey · 仅存各成员本机 Windows 凭据管理器 / DPAPI，永不发往云端"]
        KDF["Argon2id / PBKDF2-SHA256 (600k iter) · Salt = SHA256('agy-fc-salt-v1:' + family_id)"]
        HKDF["HKDF-SHA256 域分离派生"]
        KBlind["K_blind (32B) · 身份盲化子密钥"]
        KE2EE["K_e2ee (32B) · AES-256-GCM 载荷加密子密钥"]
        EdKey["Ed25519 设备私钥 · DPAPI 封存本机"]

        RawEmail["本地只读探针提取当前激活邮箱 · 内存即焚 Buffer.fill(0)"]
        RawMeta["可读业务明细: 成员昵称 / 设备备注 / 模型名 / 四类 Token 明细 / 提额留言"]

        Passkey --> KDF --> HKDF
        HKDF --> KBlind
        HKDF --> KE2EE
        RawEmail -->|"HMAC-SHA256(K_blind, lower(email))"| BlindID["account_blind_id (64-hex)"]
        RawMeta -->|"AES-256-GCM(K_e2ee, Random 96-bit IV, AAD)"| CipherBlob["e2ee_ciphertext (密文 + 128-bit Tag)"]
    end

    subgraph CloudD1["Cloudflare Worker / DO / D1 (不可信存储域 · 零明文 PII)"]
        Envelope["最小化路由与配额信封: family_id | device_uuid | account_blind_id | bucket_slot (0..4) | cost_micro_usd | remaining_ppm | window_reset_at_ms | Ed25519 公钥"]
        StoredCipher["D1 密文列 e2ee_payload: v1.{iv_b64}.{ciphertext_tag_b64} · 无 Passkey 者仅见随机乱码"]
    end

    BlindID --> Envelope
    CipherBlob --> StoredCipher
    EdKey -.->|"对请求头+载荷签名"| Envelope
```

#### 第一层：零知识密钥派生体系（`Family Passkey` + `HKDF-SHA256`）

1. **家庭组初始化**：管理员在首次建组时在浏览器本地生成随机 `family_id`（UUIDv4）与高熵 **`Family Passkey`**（例如 6 词 Diceware 助记口令或 `agy-fam-...` 256-bit Base64URL 密钥）。管理员通过家庭微信群/面对面二维码将 `Family Passkey` 分发给组内成员。
2. **本机安全封存**：各成员在插件首次绑定时输入一次 `Family Passkey`，插件立即调用 Windows 原生 `CryptProtectData`（`CurrentUser` 作用域 + `CRYPTPROTECT_UI_FORBIDDEN` + 应用专属 Entropy）将其派生的主密钥 $K_{\text{master}}$ 封存入 Windows Credential Manager（目标名 `agy-family-control:vault:<family_id>`），**绝不明文落盘，且在整个生命周期内永不通过网络发送给 Cloudflare 服务端**！
3. **严格域分离派生（Domain-Separated Subkeys）**：
   - 慢哈希抗暴力破解：$K_{\text{master}} = \text{PBKDF2-HMAC-SHA256}(\text{Passkey}, \text{SHA256}(\text{"agy-fc-salt-v1:"} \parallel \text{family\_id}), 600000, 32)$（Web 浏览器端原生 `window.crypto.subtle` 与 Node.js / Rust 100% 跨端标准兼容，无需额外 WASM 依赖！）。
   - 子密钥扩展（HKDF-SHA256）：
     - **账号盲化密钥**：$K_{\text{blind}} = \text{HKDF-Expand}(K_{\text{master}}, \text{"agy-fc/v1/account-blind"}, 32)$
     - **端到端加密密钥**：$K_{\text{e2ee}} = \text{HKDF-Expand}(K_{\text{master}}, \text{"agy-fc/v1/aes-256-gcm"}, 32)$
     - **会话跨机防碰撞混淆盐**：$K_{\text{sess}} = \text{HKDF-Expand}(K_{\text{master}}, \text{"agy-fc/v1/session-domain"}, 32)$

#### 第二层：传输与存储不可逆脱敏（Pseudonymization）

- **`account_blind_id` 生成规范**：
  $$\text{account\_blind\_id} = \text{Hex}\big(\text{HMAC-SHA256}(K_{\text{blind}}, \text{ lowercase}(\text{trim}(\text{email})))\big)$$
  - 管理员在 Web 后台配置「6 选 N」家庭成员名单时，**管理员浏览器在前端本地直接用 $K_{\text{blind}}$ 把 6 个家庭邮箱算成 6 个 `account_blind_id` 上传 D1**！
  - 成员客户端在本地用同一个 $K_{\text{blind}}$ 计算本机当前登录邮箱的 `account_blind_id` 并与下发的受管白名单比对：命中则精准归属到该成员账本，未命中则判定为私人外部账号立即进入 `Bypass` 静默模式。
  - **安全收益**：Cloudflare Worker 与 D1 数据库**从始至终没见过任何一个家庭成员的邮箱明文或 `al***@example.com` 掩码**，服务端也没有 $K_{\text{blind}}$，彻底免疫云端拖库字典枚举！
  - **组内成员间防横向枚举加固（Intra-Family Peer Isolation）**：服务端**不下发**全组 6 人的 `account_blind_id` 完整名册给普通设备，而是仅对客户端单次查询的当前 `account_blind_id` 返回命中策略（或由客户端先匹配本地预登记的个人私人号哈希直接短路进入离线 Bypass），避免组内好奇成员拿到全组哈希列表后在本地枚举其他成员的私人邮箱。
- **Cloudflare Access 登录与盲化名册的桥接技巧**：
  - 当成员登录 `agy.example.com` 查看 Web 仪表盘时，Worker 从边缘签发的 `Cf-Access-Jwt-Assertion` 中拿到登录邮箱，仅用服务端 Wrangler Secret `SERVER_ACCESS_PEPPER`（不存 D1！）计算独立的登录校验哈希：`access_login_hash = HMAC-SHA256(env.SERVER_ACCESS_PEPPER, lower(jwt.email))` 匹配 `members.access_login_hash` 放行。即便 D1 被整库拖走，攻击者没有 `SERVER_ACCESS_PEPPER` 也无法从 `access_login_hash` 反推邮箱；而对于「6 选 3」中根本不登录面板的另外 3 个 `restricted` 受限家庭账号，连 `access_login_hash` 都无需录入（置 `NULL` 即可）！
- **无硬件指纹的设备与会话标识**：
  - `device_id`：本地随机生成的 `UUIDv4`，重新绑定即轮换，**零硬件序列号/MAC/主机名采集**。
  - `session_key` 与 `event_id`：沿用长度前缀防碰撞构造 `HMAC-SHA256(device_pseudonym_key, "agy-event-v2\0" || len_be64(session_id) || session_id || step_be64)`。

#### 第三层：端到端加密模式（E2EE Mode — 默认开启，可选降级）

为兼顾服务端实时配额仲裁与零知识隐私保护，采用 **「最小化配额信封 + `AES-256-GCM` 端到端加密载荷」** 分离设计：

| 字段归属层 | 包含的具体字段 | Cloudflare 服务端 / D1 可见性 | 客户端 / Web 面板（持有 `Family Passkey`）可见性 |
| :--- | :--- | :--- | :--- |
| **配额协调明文信封**<br/>*(Server Envelope)* | `family_id`、`device_id`、`account_blind_id`、`bucket_slot`（`0..4` 对应官方五桶）、`window_reset_at_ms`、`delta_cost_micro_usd`（或本地折算耗用 `delta_ppm`）、`official_remaining_ppm`、`workload_lock_state`、`occurred_minute_ms`（时间戳按分钟取整，消除按键时序侧信道！） | 仅见匿名随机 ID 与粗粒度额度整数，足以完成毫秒级配额扣减、超额广播、防撞车锁与「幽灵跌落」对账 | 完整可用 |
| **E2EE 密文载荷**<br/>*(Client Ciphertext)* | 成员真实昵称（如“老爸/妹妹”）、账号备注（“家庭主号”）、设备友好名（“书房主机”）、**具体模型级细分账单**（`model_id`、`model_display`、`input`/`output`/`cache_read`/`cache_write` 四类精确 Token 数、上下文缓存命中率、临时提额申请备注） | **完全不可见**：D1 中仅存储 `v1.<12B随机IV>.<AES-256-GCM密文+16B认证标签>` 乱码串 | 浏览器 WebCrypto（`IndexedDB` 存不可导出的 `CryptoKey`）与本地 MCP 面板在客户端内存无缝解密渲染完整 ECharts 模型报表！ |

- **防密文篡改与防剪切粘贴攻击（AAD 绑定）**：`AES-256-GCM` 加密时必须传入 **关联认证数据（AAD）**：`AAD = UTF8("agy-fc-e2ee-v1|" + family_id + "|" + record_type + "|" + account_blind_id + "|" + time_bucket_ms)`，防止恶意服务端将成员 A 的密文账单移花接木到成员 B 行下。
- **双模式灵活适配**：
  - **`E2EE Strict`（默认推荐模式）**：凡配置了 `Family Passkey` 即默认启用；若模型价格表更新，由管理员浏览器在前端拉取密文批次解密重算或由客户端上报时附带价格目录版本号 `price_catalog_rev`。
  - **`Pseudonymous Standard`（可选标准脱敏模式）**：针对 20～50 人开源小团队若希望免口令在服务端直接按 SQL `GROUP BY model_id` 聚合或发送含模型分布的服务端邮件报表，可在建组时显式选择标准脱敏模式——此时仅放开 `model_id` 与四类 Token 整数明文入库，**第一层脱敏（零原始邮箱、零正文、零路径、零主机名、零 IP）依然强制生效不可关闭**。

#### 第四层：本地隐私透明审计与用户数据主权（Transparency & Right to Erasure）

1. **外发载荷本地透明审计日志（`outbound-audit.jsonl`）与实时检视器**：
   - 插件底层网络传输器（Single Choke-Point Transport）强制拦截记录**每一次**发往云端的真实字节载荷，追加写入 `%LOCALAPPDATA%\agy-family-control\audit\outbound-audit.jsonl`（默认滚动保留最近 `5 MiB × 2`，仅当前 Windows 用户可读）。
   - Antigravity 侧边栏 MCP App 内置 **「隐私透明审计（What Was Sent）」** 标签页，并在首次输入绑定码前提供 **「Dry-Run 预览」** 按钮：成员随时可点开核验自己电脑发出的每一条 JSON，亲眼确认只有哈希、数字与 `AES-256-GCM` 密文。
2. **一键纯本地离线模式（`Air-Gapped Local Mode`）**：
   - 插件刚安装完默认处于 **`Local-Only` 离线模式**（不连接任何外部域名）：本地配额面板、个人会话统计、上下文膨胀提醒与本机冷态合规切号向导 **100% 本地可用**，网络同步模块在未显式绑定自己的服务器前物理不加载。
3. **一键远端数据抹除（Right to Erasure & Cryptographic Shredding）**：
   - 成员本机可随时点击「退出家庭组并抹除我的云端历史」：客户端使用本机 `Ed25519` 私钥签名 `DELETE /api/v1/agent/self-erase` 请求，服务端通过 `db.batch()` 原子硬删除该设备及对应盲化账号下的 `usage_events`、`usage_rollups_daily`、`device_quota` 与 `FamilyHubDO` 缓存，并吊销设备公钥，返回带服务端签名的删除回执。
   - 在 `E2EE Strict` 模式下，销毁本机 `Family Passkey` 即同时对云端一切历史备份与 D1 Time Travel 快照实现**密码学永久粉碎（Cryptographic Erasure）**。

---

### 3.4 鉴权、防重放与防滥用体系设计

为确保暴露在公网的自托管面板子域（`agy.example.com`）与设备同步子域（`agy-api.example.com`）具备金融级抗攻击能力，设计四层纵深防御：

#### 1. 设备零共享密钥鉴权：一次性短效绑定码 + `Ed25519` 非对称请求签名

相比 1.0 在每次请求头传输静态 `Authorization: Bearer <device_token>`，2.0 升级为 **Web Crypto 原生 `Ed25519` 公私钥签名**（Cloudflare Workers 与 Node.js 22+ 均原生支持，单次验签 CPU 耗时 `< 0.2 ms`，远低于免费版 10 ms 上限）：

- **注册阶段（`POST /api/v1/agent/enroll`）**：
  - 管理员创建一次性绑定码（32 字节随机数编码为带校验位的短分组码，**有效期 15 分钟，单次消费即焚**，D1 仅存 `SHA-256(code)` 哈希，并通过 `UPDATE ... WHERE consumed_at_ms IS NULL AND expires_at_ms > ?` 原子抢占防止并发双花）。
  - 客户端在本机生成 `Ed25519` 密钥对，私钥经 Windows DPAPI 加密落盘（**私钥永不出境**），仅将 `public_key_spki_b64` 与绑定码提交服务端。服务端D1 `devices` 表仅存公钥，**服务端零共享密钥留存**（即使 D1 泄露，攻击者也无法伪造任何一台设备的上报请求！）。
- **日常同步签名规范**：
  - 每个 HTTP 请求（及 WebSocket 握手 `Upgrade` 请求）携带四个标准头：
    - `X-Agy-Device-Id: <uuid>`
    - `X-Agy-Timestamp: <unix_ms>`
    - `X-Agy-Nonce: <16字节随机base64url>`
    - `X-Agy-Signature: <Ed25519签名base64url>`
  - 规范签名原文（Canonical String，7 行以 `\n` 分隔，显式绑定设备身份 `X-Agy-Device-Id`）：
    ```text
    agy-fc-sig-v1
    <HTTP_METHOD>
    <PATH_AND_QUERY>
    <X-Agy-Device-Id>
    <X-Agy-Timestamp>
    <X-Agy-Nonce>
    <SHA256_HEX(RAW_REQUEST_BODY)>
    ```

#### 2. 严格防重放攻击（Timestamp + Nonce 双重校验）

1. **时间窗校验**：服务端首先检查 `Math.abs(Date.now() - Number(timestamp)) <= 60_000`（仅允许 ±60 秒时钟漂移；若超出则返回 `401 {"error":"clock_skew","server_time_ms":...}`，提示用户校准 Windows 系统时间，且在验签前零成本拦截过期抓包重放）。
2. **Nonce 唯一性去重**：验签通过后，在 `FamilyHubDO` 内存哈希集合（带 120 秒自动过期清理；纯 D1 模式下使用 `INSERT INTO request_nonces(nonce, expires_at_ms)` 唯一键约束）中原子登记 `device_id + ":" + nonce`；重复出现的 Nonce 直接拒绝并返回 `409 replay_detected`。

#### 3. Web 管理后台双重零信任保护（Cloudflare Access + Worker JWT 复验）

- **边缘第 1 层**：`agy.example.com` 配置 Cloudflare Access Reusable Policy（Free Plan 免费支持最多 **50 名活跃用户**，完美覆盖家庭组与 50 人小团队！），仅放行已授权邮箱通过邮箱 OTP 或 Google SSO 登录。
- **Worker 第 2 层（纵深防御，绝不盲信边缘）**：
  - `wrangler.jsonc` 强制设置 `"workers_dev": false` 与 `"preview_urls": false`，彻底关闭绕过 Access 的 `*.workers.dev` 后门域名。
  - Worker 中间件使用 `jose` 校验 `Cf-Access-Jwt-Assertion` 的 RS256 签名（公钥取自 `https://<TEAM_DOMAIN>/cdn-cgi/access/certs` 并按 Isolate 内存缓存）、严格核对 `iss`、`aud`、`exp`、`nbf`。
  - 凡涉及密钥对比（如内部 Pepper 或备用 HMAC Token），一律遵循 Cloudflare 安全规范：先对双端做定长 `SHA-256` 摘要，再调用 **`crypto.subtle.timingSafeEqual(a, b)`**，彻底消除长度与字节时序侧信道。
  - 所有非 `GET/HEAD` 管理端写接口强制校验同源 `Origin === "https://" + expectedDashboardHost` 且 `Sec-Fetch-Site !== "cross-site"`。

#### 4. 多维防滥用与资源耗尽保护（Rate Limiting & Body Cap）

- **前置请求体大小硬限制**：在读取 `request.text()` / `request.arrayBuffer()` 之前流式检查字节上限（`/enroll` 与 `/pulse` 上限 **64 KiB**，批量补传 `/events` 上限 **256 KiB**），超限立即断开返回 `413`，防止超大 JSON 撑爆 Worker 128 MB 内存或耗尽 10 ms CPU 预算。
- **Workers 原生免费 `ratelimits` 绑定**：
  - `RL_ENROLL`（单 IP 盲化桶每 60 秒最多 **5 次**，防暴力猜解绑定码）；
  - `RL_SYNC`（单 `device_id` 每 60 秒最多 **30 次**，防故障客户端死循环打爆 D1）；
  - `RL_ADMIN`（单成员每 60 秒最多 **120 次**）。

---

## 第四章：GitHub 开源架构解耦与 Google / Antigravity 合规边界审核

### 4.1 开源仓库零私有域名、零密钥硬编码规范

审计 `agy-family-monitor` v0.4.0 时发现，其公开源码（`README.md`、`docs/API.md`、`apps/worker/src/dashboard.ts:589`、`monitor.ts:156` 及客户端默认 `--server` 参数）中**硬编码了维护者自己的线上域名**。在即将开源的 `agy-family-control` 中，必须执行 **「代码与部署实例 100% 物理剥离」**：

#### 1. 仓库文件与本地私有配置严格分离目录设计

| 配置 / 文件类别 | 存放路径规范 | 是否进入 Git 仓库 | 安全说明 |
| :--- | :--- | :---: | :--- |
| **Worker 部署配置模板** | `apps/worker/wrangler.jsonc.example` | **是（公开模板）** | 域名统一写 `agy.example.com` / `agy-api.example.com`；`database_id` 固定写全零占位 `00000000-0000-0000-0000-000000000000`；预设 `workers_dev: false`、`preview_urls: false`、`invocation_logs: false`。 |
| **部署者真实 Worker 配置** | `packages/cf-hub/wrangler.jsonc` 及 `.dev.vars` | **否（`.gitignore` 强忽略）** | 部署者自己的自定义子域名、真实 D1 UUID、`ACCESS_TEAM_DOMAIN` 与 `ACCESS_AUD` 仅存在于本机未跟踪的 `wrangler.jsonc` 中。 |
| **服务端高敏密钥** | Cloudflare Wrangler Secrets（云端加密托管） | **否（严禁入任何配置文件）** | `SERVER_ACCESS_PEPPER`、`EPHEMERAL_RL_SECRET`、`ALERT_MAIL_TO` 仅通过 `npx wrangler secret put <NAME>` 注入。 |
| **客户端运行配置** | `%APPDATA%\agy-family-control\config.json`<br/>*(或 `~/.gemini/config/agy-family-control/config.json`)* | **否（位于插件目录外）** | 存放用户自己绑定的 `server_api_url`、`dashboard_url`、`family_id`、本地软硬预警开关。**存放在插件源码目录之外**，确保插件升级或 `git status` 永远碰不到用户私有配置！ |
| **客户端高敏密码学材料** | Windows Credential Manager + CurrentUser DPAPI | **否（系统凭据保险箱）** | 存放 `Ed25519` 设备私钥、由 `Family Passkey` 派生的 $K_{\text{master}}$、会话匿名化 `pseudonym_key`。禁止任何明文 JSON 降级。 |

#### 2. 推荐开源 `wrangler.jsonc.example` 标准模板（符合 Cloudflare 2026 最佳实践）

```jsonc
{
  "$schema": "../../node_modules/wrangler/config-schema.json",
  "name": "agy-family-control",
  "main": "src/index.ts",
  "compatibility_date": "2026-12-01",
  "compatibility_flags": ["nodejs_compat"],
  "workers_dev": false,
  "preview_urls": false,
  "minify": true,
  "observability": {
    "enabled": true,
    "logs": {
      "enabled": true,
      "invocation_logs": false,
      "head_sampling_rate": 1
    },
    "traces": {
      "enabled": true,
      "head_sampling_rate": 0.05
    }
  },
  "assets": {
    "directory": "../web/dist",
    "binding": "ASSETS",
    "not_found_handling": "single-page-application",
    "run_worker_first": ["/api/*"]
  },
  "d1_databases": [
    {
      "binding": "DB",
      "database_name": "agy-family-control-db",
      "database_id": "00000000-0000-0000-0000-000000000000",
      "migrations_dir": "migrations"
    }
  ],
  "durable_objects": {
    "bindings": [
      {
        "name": "FAMILY_HUB",
        "class_name": "FamilyHubDO"
      }
    ]
  },
  "migrations": [
    {
      "tag": "v1",
      "new_sqlite_classes": ["FamilyHubDO"]
    }
  ],
  "ratelimits": [
    {
      "name": "RL_ENROLL",
      "namespace_id": "4101",
      "simple": { "limit": 5, "period": 60 }
    },
    {
      "name": "RL_SYNC",
      "namespace_id": "4102",
      "simple": { "limit": 30, "period": 60 }
    },
    {
      "name": "RL_DASHBOARD",
      "namespace_id": "4103",
      "simple": { "limit": 120, "period": 60 }
    }
  ],
  "vars": {
    "DASHBOARD_HOST": "agy.example.com",
    "AGENT_API_HOST": "agy-api.example.com",
    "ACCESS_TEAM_DOMAIN": "your-team.cloudflareaccess.com",
    "ACCESS_AUD": "REPLACE_WITH_YOUR_ACCESS_APPLICATION_AUD"
  },
  "routes": [
    { "pattern": "agy.example.com", "custom_domain": true },
    { "pattern": "agy-api.example.com", "custom_domain": true }
  ]
}
```
*(注：Worker 类型接口统一通过 `npx wrangler types` 自动生成，禁止手写易漂移的 `interface Env`；对于极简无自定义域名测试者，提供配套 `scripts/setup-cloudflare.ps1` 一键脚本与 README 中的 `Deploy to Cloudflare` 按钮模板。)*

#### 3. GitHub 开源防泄密 CI 自动化门禁（`scripts/check-oss-clean.mjs`）

在 1.0 `check-public.mjs` 基础上必须扩充以下 **6 条阻断式 CI 扫描规则**（每次 `git commit` pre-commit 与 GitHub Actions PR 必跑）：
1. **私有域名与个人标识扫描**：拦截除 `example.com` / `example.org` / `localhost` / 官方文档域名以外的任何非中立私有部署域名、真实 `*.cloudflareaccess.com` 团队前缀及非零 `database_id` UUID；
2. **本机绝对路径扫描**：拦截 `[A-Z]:[\\/]Users[\\/](?!Public|Default|<)` 与 `/Users/`、`/home/` 真实开发者用户名路径；
3. **邮箱明文扫描**：拦截一切非 `@example.com` / `@users.noreply.github.com` 的真实邮箱地址；
4. **全谱系密钥特征扫描**：覆盖 PEM 私钥、Google OAuth（`'ya29' + '.'`、`'1//' + '0'` 前缀）、JWT（`'eyJ' + '<base64url>.'` 三段式令牌）、Cloudflare API Token、GitHub PAT（`'ghp' + '_'` / `'github_pat' + '_'`）；
5. **二进制与数据库混入拦截**：拒绝任何 `*.db`、`*.sqlite`、`*.jsonl`（除经消毒检验的 `fixtures/` 外）、`*.exe`、`*.pfx`、`wrangler.jsonc` 入库；
6. **上游开源许可证溯源校验**：若复用了 `CC Switch` 或 `agy-family-monitor` 的 MIT 解析算法与测试基线，强制校验根目录 `LICENSE`（MIT）与 `THIRD_PARTY_NOTICES.md`（保留原始 Copyright 与固定上游 Commit SHA）完整存在。

> [!NOTE]
> **开源清洁度验证说明**：
> 本报告全篇及所有架构文档已严格执行 **100% 域名中立（`example.com` / `example.org`）与 Zero-PII 脱敏**（零个人邮箱、零密钥、零真实数据库 ID、零本机开发者路径、零维护者自有生产域名暴露），可直接通过 `node ./scripts/check-oss-clean.mjs` 无参数严格门禁校验。

---

### 4.2 Google / Antigravity 服务条款（ToS）合规审核与功能红绿灯矩阵

开源插件想要在 GitHub 长期健康存活、不招致厂商法务下架（DMCA / Cease & Desist），且确保使用插件的家庭成员 **100% 零封号风险**，必须在架构层划清 **「合规的家庭成员自愿配额协同与本地多账号隔离」** 与 **「违规的自动化风控绕过、凭据盗取与黑产拼车共享」** 的铁律边界：

| 行为 / 功能维度 | 绿区（100% 合规 · `agy-family-control` 核心定位） | 红区（严令禁止 · 绝不开发、绝不合并相关 PR） |
| :--- | :--- | :--- |
| **1. 账号共享范围与商业边界** | 服务于 Google 官方允许的 **Google Family Group（最多 6 名真实家庭成员）** 或每人拥有各自独立授权账号的同意制开发小团队，进行**透明的用量记账与预算协调**。 | **严禁用于商业黑产「共享号拼车/出租/转售」**；严禁提供多租户计费网关、卡密分发或向陌生人二次售卖官方订阅额度。 |
| **2. 登录认证与凭据生命周期** | 每位成员在本机通过 **Google 官方未修改的系统浏览器 OAuth 流程** 亲自登录本人名下的 Google 账号；插件对活动凭据仅做本地内存即焚的邮箱盲化校验。 | **严禁读取并上传、跨设备复制、云端托管或下发任何 Google OAuth `refresh_token` / `access_token` / Cookie**（云端共享凭据池必触发 Google 异地并发风控封号且涉嫌凭据窃取）。 |
| **3. 客户端与通信完整性** | 完全使用 Antigravity 官方公开原生扩展点（`plugin.json`、`hooks.json`、MCP Server & MCP App UI、官方 CLI `/usage` 只读命令、本地会话 JSONL 只读解析）。 | **严禁二进制篡改与中间人劫持**：不修改 `Antigravity.exe` / `language_server*.exe`、不注入 DLL、不挂自签名 TLS 根证书解密/篡改官方 RPC 流量、不干扰或屏蔽内置安全模块（`sir_flash_lite` / `severe_internal_risks_agy` / `agy_tool_safety`）、不搭建 AI API 反向代理池。 |
| **4. 配额护栏执行方式** | **用户态自愿护栏（Voluntary Cooperative Guardrail）**：利用 Antigravity 原生 `PreInvocation` / `PreToolUse` Hook 在家庭共享子预算耗尽时温和拦截新推理并提示切回个人账号，不以任何形式破坏操作系统网络栈。 | **严禁植入恶意监控/Rootkit 式强控特征**：放弃 `NT AUTHORITY\SYSTEM` 防杀守护进程与 `WFP` 驱动级防火墙断网方案；**严禁采集任何对话正文、屏幕截图、键盘记录或工作代码**（彻底与违规员工监控软件 Bossware 划清界限）。 |
| **5. 多账号切换机制** | **人工显式确认 + 零串号安全隔离**：鉴于 Windows 下 Antigravity 主账号共享系统级单凭据槽位 `gemini:antigravity`（同一 OS 用户下仅靠 `--user-data-dir` 并发双开仍会争抢同一凭据槽导致串号！），开源默认走 **官方原生 Sign-Out / Sign-In 引导（检查无运行态会话与家庭租约锁）**，真并发双开引导采用 **独立 Windows 本地系统账户或独立 WSL2 实例**；本机冷态凭据槽切换仅作为默认关闭的纯本地高级选项（须满足全写入进程 100% 退出 + 哈希冲突预检 + ≥ 120 秒冷却期）。 | **严禁运行态热覆盖凭据**（防产生 A 邮箱 + B 令牌的「嵌合体污染凭据 Chimera Credential」触发 Google 安全锁号）；**严禁无人值守自动轮换多账号接力跑批（Automated Quota-Farming / Rate-Limit Circumvention）**！切号必须永远由真人在 UI 上手动点击触发。 |

---

### 4.3 开源仓库必备合规文档体系设计（`SECURITY.md`、`PRIVACY.md` 与免责声明）

`agy-family-control` 开源仓库发布前，必须在根目录配齐以下三份标准化法律与安全基石文档：

#### 1. `SECURITY.md`（安全策略与私密漏洞披露规范）核心必备条款
- **私密披露通道**：强制引导安全研究者使用 **GitHub Private Vulnerability Reporting（Security Advisories）** 上报鉴权绕过、密码学实现缺陷、本地凭据保护或 Hook 注入漏洞；明确禁止在公开 Issue / Discussion 中粘贴利用代码、真实 `transcript.jsonl`、绑定码或数据库导出文件。
- **威胁模型与安全承诺边界**：明确声明本插件运行在当前登录 Windows 用户权限下（非内核驱动、非反作弊级硬件防篡改），本地护栏旨在为互信家庭/团队提供防误用预算协同，而恶意绕过由服务端无侵入的「共享池差额对账告警」兜底。
- **构建产物供应链可信验证**：鉴于个人开源项目初期可能不含商业 EV 代码签名证书，承诺所有 Release 构建均通过公开 GitHub Actions 工作流自动编译，同步发布 `SHA256SUMS.txt` 并启用 **GitHub Artifact Attestations（SLSA 构建溯源证明，`gh attestation verify`）**，杜绝本地手工打包投毒。

#### 2. `PRIVACY.md`（零知识隐私白皮书）核心必备条款
- **一张图看懂数据边界**：以表格逐字段列出「仅留本机永不出境的数据（12 类黑名单）」、「发往自建 Cloudflare 服务器的最小化匿名信封」与「经 `Family Passkey` 端到端加密的 `AES-256-GCM` 密文列」。
- **零默认遥测承诺（Zero Telemetry to Maintainers）**：声明开源代码**不含任何指向项目作者/维护者的统计埋点、崩溃上报或更新检查请求**；未绑定用户自己的 Cloudflare 实例前为 100% 纯离线运行。
- **私人账号 100% 物理静默承诺（Bypass Mode Guarantee）**：用通俗语言向家庭成员解释为什么切换到个人 Google 账号后插件绝不记录半个字节，并教成员如何随时打开本地 `%LOCALAPPDATA%\agy-family-control\audit\outbound-audit.jsonl` 自查自证，以及如何一键自助抹除云端历史。

#### 3. `README.md` 与软件内必带的法律免责与合理使用声明（Disclaimer & Acceptable Use）
1. **非官方关联声明（Non-Affiliation）**：明确标注 *"agy-family-control is an independent, community-built open-source project and is not affiliated with, endorsed by, or sponsored by Google LLC or Cloudflare, Inc. Antigravity and Google are trademarks of Google LLC."*
2. **估算非账单声明（Estimation Notice）**：明确说明插件展示的 API 等效美元金额与共享池校准比例均为基于公开模型单价与官方 CLI `/usage` 读数的经验性预算参考，**不代表 Google 官方计费账单，亦不可作为指责他人违规的绝对法律证据**。
3. **合规使用承诺（Acceptable Use & ToS Compliance）**：明确告知用户必须遵守 Google 服务条款与所在地隐私法规；严禁将本软件用于未经设备使用者知情同意的秘密监控（必须在侧边栏显著展示当前受管/直通状态），严禁用于非法账号共享牟利或自动化规避服务商速率限制；因用户违规改装或滥用导致的任何账号限制，由使用者自行承担。

---

## 第五章：面向 `agy-family-control` 的架构裁定汇总清单（可直接进入规格设计）

| 决策项 | 最终审计裁定方案 |
| :--- | :--- |
| **自托管实例部署域名拓扑** | 首选独立净空域名 Zone（`example.com`）：面板绑 **`agy.example.com`**（整域挂 Cloudflare Access 零信任登录 + 零外部源严格 CSP），插件同步绑 **`agy-api.example.com`**（无 HTML 登录重定向，Worker 按 `Host` 硬隔离路由）；**严禁触碰既有业务站点 Worker，严禁在既有站点根域做路径挂载**。 |
| **Cloudflare 后端标准栈** | **Workers + SQLite Durable Object (`FamilyHubDO` 启用 WebSocket Hibernation) + D1 预聚合卷表 (`usage_rollups_daily`) + 原生 `ratelimits` 绑定**；弃用 KV，弃用账户级高频 Cron（改用 DO `alarm()` 5 分钟合并刷盘），支持 WS 受阻时自动无缝回退单接口 HTTP `/api/v1/sync/pulse`。 |
| **隐私与密码学基线** | 12 类绝对禁传黑名单（闭合 Schema + Canary 门禁）+ 本机 DPAPI 封存 `Family Passkey` 派生 $K_{\text{blind}}$（客户端算 `account_blind_id`，**D1 零明文/半掩码邮箱**）与 $K_{\text{e2ee}}$（默认开启 `AES-256-GCM` 端到端加密成员昵称与模型级细分账单）+ 本地 `outbound-audit.jsonl` 实时透明可查 + 一键纯本地模式与一键云端抹除。 |
| **设备鉴权与后台防线** | 15 分钟单次绑定码（仅存哈希）注册本机 **Ed25519 公钥**（私钥存 Windows DPAPI 永不出境）+ 请求头 `Timestamp (±60s) + Nonce (120s TTL)` 防重放；后台禁用 `workers_dev` / `preview_urls` / `invocation_logs`，执行 Access JWT 边缘+Worker 双重验签与 `timingSafeEqual` 常量时间比对。 |
| **Windows 管控与开源合规** | **彻底砍掉 2.0 草案的 `SYSTEM` 服务与 `WFP` 防火墙断网驱动**，改用零提权用户态 Antigravity `hooks.json` 温和拦截 + DO `/goal` & `/swarm` 180 秒自愈防撞车租约广播 + 服务端「幽灵跌落」对账抓鬼；开源仓库零私有域名硬编码，配齐 `wrangler.jsonc.example`、`check-oss-clean.mjs`、`SECURITY.md`、`PRIVACY.md` 与 ToS 合规声明。 |

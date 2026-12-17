# 局域网 HTTP / Direct LAN HTTP

**默认使用 HTTPS。** 这个选项只适用于隔离的自托管测试网络。HTTP 会泄露登录证明、管理令牌、绑定码和用量元数据。能修改页面的人也能窃取密钥和明文。请求签名无法验证服务端身份或响应，客户端加密无法阻止页面篡改。只用临时测试账号、虚构会话和一次性凭据。

**HTTPS remains the default.** Use this option only on an isolated self-hosted test network. HTTP exposes login proofs, administrator tokens, enrollment codes and usage metadata. Someone who alters the page can steal keys and plaintext. Signed requests do not authenticate the server or its responses. Use disposable accounts, credentials and synthetic conversations.

## 网络边界 / Network boundary

- 一个服务只接受一个规范 HTTP 源。支持 RFC 1918 IPv4 和 IPv6 ULA 字面地址，IPv6 源使用方括号。客户端名单填写直接对端的 IP，多项用逗号分隔。用防火墙另行限制入口。地址不能证明身份。
- 每个家庭在每台设备上独立授权。邀请、现有绑定和其他家庭的授权均不能开启 HTTP。域名、反向代理、公网、端口映射到外网、双域名部署和 Cloudflare 请使用 HTTPS。不要把反代或 NAT 网关加入允许名单。
- Each server accepts one canonical origin with a literal RFC 1918 IPv4 or IPv6 ULA address. Put brackets around IPv6 in the URL only. List the exact direct peer IPs, separated by commas, and restrict the firewall separately. IP addresses are not identities.
- Approve each family separately on each device. Invitations and existing bindings cannot grant permission. Use HTTPS for DNS names, reverse proxies, public traffic, dual hosts and Cloudflare. Do not allow a proxy or NAT gateway as a substitute for individual peers.

## 服务端 / Server

在全新目录中使用本分支源码，准备独立的数据库和服务端密钥。以下示例假设已通过受保护的环境注入不同的高熵 `DASHBOARD_ADMIN_TOKEN` 和 `SERVER_ACCESS_PEPPER`。勿复用现有部署的端口、容器、卷和凭据。不要开启旧测试开关 `ALLOW_INSECURE_HTTP`。浏览器访问也需在允许名单内。

Use a fresh checkout and database. Supply distinct high-entropy `DASHBOARD_ADMIN_TOKEN` and `SERVER_ACCESS_PEPPER` through the protected deployment environment. Keep existing ports, containers, volumes and credentials separate. Leave the legacy `ALLOW_INSECURE_HTTP` switch off. Include the browser machine in the peer list.

### Node

使用 Node 24 和 pnpm。从仓库根目录运行，替换示例地址。Windows 可在 PowerShell 中用 `$env:NAME = 'value'` 设置同名环境变量。启动时才加载可选浏览器加密依赖。

Use Node 24 and pnpm from the repository root. Replace the example addresses. In PowerShell set the same variables with `$env:NAME = 'value'`. The optional browser dependencies load only in LAN mode.

```sh
pnpm install --frozen-lockfile
npm ci --prefix packages/server-node/lan-http --omit=dev --ignore-scripts
export HOST=192.168.10.2 PORT=18787 TRUST_PROXY=false
export DB_PATH="$PWD/lan-data/hub.db"
export LAN_HTTP_ORIGIN=http://192.168.10.2:18787
export LAN_HTTP_CLIENTS=192.168.10.3,192.168.10.4
node packages/server-node/src/server.mjs
```

### Docker

在未运行原 Compose 服务的测试机上单独构建。示例将宿主私网地址的 18787 映射到容器内的 8787。若 Docker 没有保留真实客户端地址，保持拒绝连接并改用 HTTPS。IPv6 需要 Docker 网络支持 IPv6，使用独立 Node 时可以设置 `HOST=fd12:3456::2`、`LAN_HTTP_ORIGIN=http://[fd12:3456::2]:18787`、`LAN_HTTP_CLIENTS=fd12:3456::3`。

Build separately on a test host without an existing instance of this Compose service. The example publishes container port 8787 on port 18787 of the host's private interface. Use HTTPS if Docker hides the actual peer. IPv6 requires IPv6 networking. For standalone Node, an example is `HOST=fd12:3456::2`, `LAN_HTTP_ORIGIN=http://[fd12:3456::2]:18787`, `LAN_HTTP_CLIENTS=fd12:3456::3`.

```sh
export INSTALL_LAN_HTTP=true TRUST_PROXY=false
export BIND_HOST=192.168.10.2 PORT=18787
export LAN_HTTP_ORIGIN=http://192.168.10.2:18787
export LAN_HTTP_CLIENTS=192.168.10.3,192.168.10.4
docker compose -p family-lan-test up -d --build
```

## 桌面插件 / Desktop plugin

使用同一版本的插件。从源码安装可运行 `bash scripts/install.sh --source .` 或在 Windows 运行 `.\install.ps1 -SourceDir .`。请先在独立测试用户中操作。打开看板，核对 HTTP 警告，完成初始化并签发单设备邀请。通过可信渠道独立核对家庭 UUID 和服务地址，在客户端源码根目录执行下列命令，替换示例中的 UUID 与地址。末尾不加斜杠。

Install the matching plugin in a dedicated test user profile with `bash scripts/install.sh --source .` or `.\install.ps1 -SourceDir .` on Windows. Confirm the HTTP warning in the dashboard, initialize the test family and issue a one-device invitation. Verify its family UUID and origin through a trusted channel. From the client checkout run the following command with those values and no trailing slash.

```sh
node scripts/lan-http.mjs allow-insecure 00000000-0000-4000-8000-000000000001 http://192.168.10.2:18787
```

重启测试插件，在「绑定与安全」粘贴完整邀请，或填写同一服务地址、家庭 UUID 和绑定码。先测试连接，再输入单独收到的家庭密钥。密钥仍由系统凭据库保管。独立 CLI 的 `join` 命令保持原 HTTPS 策略。

Restart the test plugin. In Sync & Safety, paste the invitation or enter the same origin, family UUID and enrollment code manually. Test the connection, then enter the separately delivered family key. The plugin retains its existing OS vault. The standalone CLI's `join` command keeps its existing HTTPS policy.

- HTTP 设备接口只允许健康检查、绑定、密钥信封、身份探测、名册和同步。禁止重定向，跳过应用代理，开启 Node 环境代理会停止请求。保持 MCP 进程运行，约每 30 秒检查一次同步。断线后重新确认身份，按既有队列退避补传。身份不明的记录不会自动归到新账号。
- The permitted client paths are health, enrollment, key envelope, identity probe, roster and sync. Redirects are rejected, application proxies are bypassed and Node environment proxy mode is rejected. The running MCP process checks for a heartbeat about every 30 seconds. Reconnection revalidates identity and respects queue backoff. Unattributed records are not backfilled under a new login.
- WebSocket、私聊、投票、网页交接和远程擦除等功能仍需 TLS。非安全浏览器上下文使用本地打包的 Noble 实现，仅覆盖看板所需算法。JavaScript 密钥句柄不具备原生 CryptoKey 的隔离保证。
- WebSockets, private chat, voting, web handoff and remote erasure still require TLS. Browsers without SubtleCrypto use locally bundled Noble primitives for dashboard operations. JavaScript key handles lack native CryptoKey isolation.

## 撤销 / Revocation

```sh
node scripts/lan-http.mjs revoke 00000000-0000-4000-8000-000000000001
```

授权文件位于客户端状态目录的 `lan-http/<family-uuid>.origin`，仅保存服务地址。撤销后重新启动测试插件。服务端清空两个 `LAN_HTTP_*` 变量，恢复安全入口后重新启动。显式重新绑定 HTTPS，轮换测试凭据。撤销不能收回已发送的请求。

The permission file `lan-http/<family-uuid>.origin` in the client state directory contains only the origin. Restart the test plugin after revocation. Clear both `LAN_HTTP_*` variables on the server, restore the TLS endpoint and restart it. Re-enroll explicitly with HTTPS and rotate test credentials. Revocation cannot recall sent requests.

## 回归验证 / Validation

在隔离环境完成正常构建与单元测试。Chrome 和 OpenSSL 用于浏览器与 TLS 测试。容器测试使用 Linux 版可选依赖，内网中运行安装后的插件、临时服务端和模拟的宿主身份及会话接口。

Run the normal build and unit tests in isolation. The browser and TLS tests need Chrome and OpenSSL. The container test needs Linux builds of the optional dependencies. It runs the installed plugin and a temporary server with synthetic host identity and conversation APIs on an internal network.

```sh
pnpm build
pnpm typecheck
pnpm test
npm ci --prefix packages/server-node/lan-http --ignore-scripts
npm test --prefix packages/server-node/lan-http
```

在已安装 Linux 依赖的工作区运行容器测试。/ From a checkout with Linux dependencies run the container test.

```sh
net=$(docker network create --internal "family-lan-$(uuidgen)")
docker run --rm --network "$net" -v "$PWD:/work:ro" -w /work -e LAN_HTTP_TEST_CONTAINER=1 node:24.22.2-bookworm-slim node packages/server-node/lan-http/plugin.test.mjs
docker network rm "$net"
```

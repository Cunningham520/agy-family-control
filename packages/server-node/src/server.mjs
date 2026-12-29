#!/usr/bin/env node
// Zero-dependency Node 22+ HTTP server for Docker & self-hosted deployments.
// Reuses 100% of `@agy-family-control/cf-hub`'s modular core (E2EE, Ed25519 auth,
// FamilyHubDO, Zero-PII forensics, 6-channel webhooks, 3-tier ETag pricing sync).

import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { isIP } from "node:net";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createD1SqliteAdapter, DEFAULT_MIGRATIONS_DIR } from "./db-sqlite.mjs";
import { createNodeFamilyHubNamespace } from "./do-sqlite.mjs";

const PROXY_HEADERS_ALL = new Set([
  "cf-connecting-ip",
  "cf-ipcountry",
  "x-forwarded-for",
  "x-real-ip",
  "x-forwarded-host",
  "x-forwarded-proto",
]);
const INTERNAL_RL_HEADERS = new Set([
  "x-agy-internal-client-ip",
  "x-agy-internal-rl-token",
]);
const SAFE_HOST_RE = /^[A-Za-z0-9.\-:\[\]]{1,255}$/;
const ERROR_HEADERS = Object.freeze({"Content-Type":"application/json; charset=utf-8", "Cache-Control":"no-store", "X-Content-Type-Options":"nosniff"});
const MAX_HTTP_BODY_BYTES = 256 * 1024;
const SHUTDOWN_FORCE_CLOSE_MS = 3_000;
const WAL_CHECKPOINT_INTERVAL_MS = 6 * 60 * 60 * 1000;

function randomHexSecret(bytes = 24) {
  return randomBytes(bytes).toString("hex");
}

function normalizeClientIp(raw) {
  let val = String(raw || "").split(",")[0].trim();
  if (!val) return "";
  if (val.toLowerCase().startsWith("::ffff:")) {
    const v4 = val.slice(7);
    if (isIP(v4) === 4) val = v4;
  }
  return isIP(val) !== 0 ? val : "";
}

export function extractLastValidIp(raw) {
  const parts = String(raw || "").split(",");
  for (let i = parts.length - 1; i >= 0; i--) {
    const ip = normalizeClientIp(parts[i]);
    if (ip) return ip;
  }
  return "";
}

/**
 * Starts the self-hosted Node 22+ HTTP server backed by `node:sqlite`.
 */
export async function startNodeServer({
  port = Number(process.env.PORT || 8787),
  host = process.env.HOST || "0.0.0.0",
  dbPath = process.env.DB_PATH || resolve(process.cwd(), "data", "agy-family-control.db"),
  guidesDir = resolve(dirname(dbPath), "admin-guides"),
  migrationsDir = DEFAULT_MIGRATIONS_DIR,
  dashboardAdminToken = String(process.env.DASHBOARD_ADMIN_TOKEN || "").trim(),
  serverAccessPepper = String(process.env.SERVER_ACCESS_PEPPER || "").trim(),
  legacyServerAccessPeppers = String(
    process.env.LEGACY_SERVER_ACCESS_PEPPERS || "",
  ).trim(),
  ephemeralRlSecret = String(process.env.EPHEMERAL_RL_SECRET || "").trim(),
  webhookEncryptionKey = String(process.env.WEBHOOK_ENCRYPTION_KEY || "").trim(),
  publicHost = String(process.env.PUBLIC_HOST || "").trim(),
  dashboardHost = String(process.env.DASHBOARD_HOST || "").trim(),
  agentApiHost = String(process.env.AGENT_API_HOST || "").trim(),
  singleOriginMode = String(process.env.SINGLE_ORIGIN_MODE || "").trim(),
  realtimeDisabled = String(process.env.REALTIME_DISABLED || "").trim(),
  cfAccessTeamDomain = String(process.env.CF_ACCESS_TEAM_DOMAIN || "").trim(),
  cfAccessAud = String(process.env.CF_ACCESS_AUD || "").trim(),
  requireCloudflareAccessEdge = String(
    process.env.REQUIRE_CLOUDFLARE_ACCESS_EDGE || "",
  ).trim(),
  trustProxy = process.env.TRUST_PROXY || "",
  allowInsecureHttp = String(process.env.ALLOW_INSECURE_HTTP || "").trim(),
  disableBackgroundJobs = dbPath === ":memory:",
  pricingFetchFn = undefined,
  webhookFetchFn = undefined,
  lanHttpOrigin = process.env.LAN_HTTP_ORIGIN?.trim() || "",
  lanHttpClients = process.env.LAN_HTTP_CLIENTS?.trim() || "",
} = {}) {
  const cfHubMod = await import("../../cf-hub/src/index.ts");
  const worker = cfHubMod.default;
  const FamilyHubDOClass = cfHubMod.FamilyHubDO;

  const effectiveAdminToken = dashboardAdminToken || randomHexSecret(24);
  const generatedAdminToken = !dashboardAdminToken;
  const effectivePepper = serverAccessPepper || randomHexSecret(32);
  const effectiveRlSecret = ephemeralRlSecret || randomHexSecret(32);
  const internalRlToken = randomHexSecret(32);

  const trustProxyMode = String(trustProxy === true ? "true" : trustProxy || "")
    .trim()
    .toLowerCase();
  const isCloudflareProxy = trustProxyMode === "cloudflare";
  const isStandardProxy = ["1", "true", "yes"].includes(trustProxyMode);
  const trustProxyEnabled = isCloudflareProxy || isStandardProxy;
  let acceptLanRequest;
  let lanDashboard;
  if (lanHttpOrigin || lanHttpClients) {
    if (trustProxyEnabled || dashboardHost || agentApiHost || publicHost ||
        ["0", "false", "no"].includes(singleOriginMode.toLowerCase()) ||
        ["1", "true", "yes"].includes(allowInsecureHttp.toLowerCase())) {
      throw new Error("LAN HTTP needs direct single-origin access without proxy, host or legacy HTTP overrides");
    }
    const { lanPolicy } = await import("./lan-policy.mjs");
    acceptLanRequest = lanPolicy(lanHttpOrigin, lanHttpClients);
    const { buildLanDashboard } = await import("../lan-http/dashboard.mjs");
    lanDashboard = await buildLanDashboard();
    console.warn("Insecure LAN HTTP enabled. Credentials can be intercepted and pages modified.");
  }
  const allowInsecureFlag = Boolean(acceptLanRequest) ||
    ["1", "true", "yes"].includes(allowInsecureHttp.toLowerCase()) ||
    dbPath === ":memory:";

  const d1 = await createD1SqliteAdapter({
    dbPath,
    migrationsDir,
    autoMigrate: true,
  });

  const doDataDir =
    dbPath === ":memory:" ? ":memory:" : resolve(dirname(dbPath), "do-state");
  const doNs = await createNodeFamilyHubNamespace({
    dataDir: doDataDir,
    FamilyHubDOClass,
  });

  const resolvedDashboardHost = dashboardHost || publicHost;
  const resolvedAgentApiHost = agentApiHost || publicHost;
  const hasDistinctDualHosts =
    Boolean(resolvedDashboardHost) &&
    Boolean(resolvedAgentApiHost) &&
    resolvedDashboardHost.toLowerCase() !== resolvedAgentApiHost.toLowerCase();
  const resolvedSingleOriginMode = singleOriginMode
    ? singleOriginMode
    : hasDistinctDualHosts
      ? "false"
      : "true";
  const resolvedRealtimeDisabled = realtimeDisabled || "true";

  const env = {
    DB: d1,
    ADMIN_GUIDES: {
      async get(key) {
        if (!["admin-zh-CN.pdf", "admin-en.pdf"].includes(key)) return null;
        try {
          return { body: await readFile(resolve(guidesDir, key)) };
        } catch (error) {
          if (error.code === "ENOENT") return null;
          throw error;
        }
      },
    },
    FAMILY_HUB: doNs,
    SINGLE_ORIGIN_MODE: resolvedSingleOriginMode,
    REALTIME_DISABLED: resolvedRealtimeDisabled,
    DASHBOARD_HOST: resolvedDashboardHost,
    AGENT_API_HOST: resolvedAgentApiHost,
    SERVER_ACCESS_PEPPER: effectivePepper,
    ...(legacyServerAccessPeppers
      ? { LEGACY_SERVER_ACCESS_PEPPERS: legacyServerAccessPeppers }
      : {}),
    EPHEMERAL_RL_SECRET: effectiveRlSecret,
    __AGY_NODE_INTERNAL_RL_TOKEN: internalRlToken,
    DASHBOARD_ADMIN_TOKEN: effectiveAdminToken,
    ...(cfAccessTeamDomain
      ? { CF_ACCESS_TEAM_DOMAIN: cfAccessTeamDomain }
      : {}),
    ...(cfAccessAud ? { CF_ACCESS_AUD: cfAccessAud } : {}),
    ...(requireCloudflareAccessEdge
      ? { REQUIRE_CLOUDFLARE_ACCESS_EDGE: requireCloudflareAccessEdge }
      : {}),
    ...(webhookEncryptionKey
      ? { WEBHOOK_ENCRYPTION_KEY: webhookEncryptionKey }
      : {}),
    ...(allowInsecureFlag ? { ALLOW_INSECURE_HTTP_FOR_TESTS: "true" } : {}),
    ...(pricingFetchFn ? { __TEST_PRICING_FETCHER: pricingFetchFn } : {}),
    ...(webhookFetchFn ? { __TEST_WEBHOOK_FETCHER: webhookFetchFn } : {}),
  };
  doNs.bindEnv(env);

  const configuredHostSet = new Set(
    [resolvedDashboardHost, resolvedAgentApiHost]
      .map((h) => String(h || "").trim().toLowerCase())
      .filter(Boolean),
  );
  const stripPortLower = (h) => {
    const s = String(h || "").trim().toLowerCase();
    if (!s) return "";
    if (s.startsWith("[")) {
      const end = s.indexOf("]");
      return end > 0 ? s.slice(0, end + 1) : s;
    }
    return s.replace(/:\d+$/, "");
  };

  const server = createServer(async (req, res) => {
    try {
      const rawPath = req.url || "/";
      if (
        !rawPath.startsWith("/") ||
        rawPath.startsWith("//") || rawPath.includes("\\") ||
        /[\r\n\0]/.test(rawPath)
      ) {
        res.writeHead(400, ERROR_HEADERS);
        res.end(JSON.stringify({ error: "invalid_request_url" }));
        return;
      }

      const rawProto = trustProxyEnabled
        ? String(req.headers["x-forwarded-proto"] || "")
            .split(",")[0]
            .trim()
            .toLowerCase()
        : "";
      const proto = rawProto === "https" || rawProto === "http" ? rawProto : "http";
      const rawReqHost = String(req.headers.host || "")
        .split(",")[0]
        .trim();
      const rawFwdHost = trustProxyEnabled
        ? String(req.headers["x-forwarded-host"] || "")
            .split(",")[0]
            .trim()
        : "";
      const reqHostMatchesConfigured =
        rawReqHost.length > 0 && configuredHostSet.has(stripPortLower(rawReqHost));
      const fwdHostMatchesConfigured =
        rawFwdHost.length > 0 && configuredHostSet.has(stripPortLower(rawFwdHost));
      // Prefer explicit `Host` whenever it matches a configured dashboard/agent host (supports
      // Caddy/reverse-proxy relays setting `header_up Host` while forwarding an outer `X-Forwarded-Host`),
      // then matched `X-Forwarded-Host` (Nginx/upstream proxies), else `rawFwdHost || rawReqHost`.
      const candidateHost = reqHostMatchesConfigured
        ? rawReqHost
        : fwdHostMatchesConfigured
          ? rawFwdHost
          : rawFwdHost || rawReqHost;
      const base = `${proto}://${candidateHost}`;
      if (!SAFE_HOST_RE.test(candidateHost) || !URL.canParse(base) || !URL.canParse(rawPath, base)) {
        res.writeHead(400, ERROR_HEADERS);
        res.end(JSON.stringify({ error: "invalid_request_url" }));
        return;
      }
      const url = new URL(rawPath, base);
      if (acceptLanRequest && !acceptLanRequest(req, url)) {
        res.writeHead(403, ERROR_HEADERS);
        res.end();
        return;
      }

      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) {
        if (v === undefined) continue;
        const lk = k.toLowerCase();
        if (INTERNAL_RL_HEADERS.has(lk)) continue;
        if (!trustProxyEnabled && PROXY_HEADERS_ALL.has(lk)) continue;
        if (isStandardProxy && lk === "cf-connecting-ip") continue;
        headers.set(k, Array.isArray(v) ? v.join(", ") : v);
      }
      if (isStandardProxy) {
        headers.delete("cf-connecting-ip");
      } else if (!trustProxyEnabled) {
        headers.delete("cf-connecting-ip");
        headers.delete("x-forwarded-for");
        headers.delete("x-real-ip");
      }
      const socketIp = normalizeClientIp(req.socket?.remoteAddress);
      const clientIp = isCloudflareProxy
        ? normalizeClientIp(req.headers["cf-connecting-ip"]) || socketIp
        : isStandardProxy
          ? normalizeClientIp(req.headers["x-real-ip"]) ||
            extractLastValidIp(req.headers["x-forwarded-for"]) ||
            socketIp
          : socketIp;
      if (clientIp) {
        headers.set("X-Agy-Internal-Client-Ip", clientIp);
      }
      headers.set("X-Agy-Internal-Rl-Token", internalRlToken);
      if (candidateHost) {
        headers.set("host", candidateHost);
      }

      const method = String(req.method || "GET").toUpperCase();
      if (method === "GET" && (url.pathname === "/health" || url.pathname === "/healthz")) {
        try {
          const probe = d1.sqlite.prepare("SELECT 1 AS ok").get();
          if (!probe || probe.ok !== 1) {
            throw new Error("db_probe_failed");
          }
        } catch {
          res.writeHead(503, ERROR_HEADERS);
          res.end(JSON.stringify({ ok: false, status: "db_error" }));
          return;
        }
      }

      let body = undefined;
      if (method !== "GET" && method !== "HEAD") {
        const chunks = [];
        let total = 0;
        for await (const chunk of req) {
          total += chunk.length;
          if (total > MAX_HTTP_BODY_BYTES) {
            res.writeHead(413, ERROR_HEADERS);
            res.end(JSON.stringify({ error: "payload_too_large" }));
            return;
          }
          chunks.push(chunk);
        }
        body = Buffer.concat(chunks);
      }

      const webReq = new Request(url.toString(), {
        method,
        headers,
        body,
      });

      const pendingWaitUntils = [];
      const ctx = {
        waitUntil(p) {
          pendingWaitUntils.push(Promise.resolve(p).catch(() => {}));
        },
        passThroughOnException() {},
      };

      // Keep shell authentication, CSP and rate limits. Never reuse a native JS ETag.
      const lanScript = lanDashboard && proto === "http" && method === "GET" && url.pathname === "/app.js";
      if (lanScript) webReq.headers.delete("if-none-match");
      let webRes = await worker.fetch(webReq, env, ctx);
      if (lanScript && webRes.status === 200) {
        webRes = new Response(lanDashboard(await webRes.text()), { headers: webRes.headers });
        webRes.headers.delete("etag");
        webRes.headers.set("cache-control", "no-store");
      }
      if (pendingWaitUntils.length > 0) {
        await Promise.allSettled(pendingWaitUntils);
      }

      const outHeaders = {};
      webRes.headers.forEach((v, k) => {
        outHeaders[k] = v;
      });
      res.writeHead(webRes.status, outHeaders);
      if (webRes.status === 204 || webRes.status === 205 || webRes.status === 304 || method === "HEAD") {
        res.end();
      } else {
        const buf = Buffer.from(await webRes.arrayBuffer());
        res.end(buf);
      }
    } catch {
      res.writeHead(500, ERROR_HEADERS);
      res.end(JSON.stringify({ error: "internal_error" }));
    }
  });

  let alarmTimer = null;
  let pricingTimer = null;
  let walCheckpointTimer = null;
  if (!disableBackgroundJobs) {
    // Periodic DO alarm loop (flushes buffered usage & evicts idle quiescent handles every 30s)
    alarmTimer = setInterval(async () => {
      const nowMs = Date.now();
      try {
        await doNs.runDueAlarms(nowMs, false);
      } catch {
        // Ignore transient alarm errors
      }
      try {
        doNs.evictIdleEntries({ nowMs });
      } catch {
        // Ignore transient eviction errors
      }
    }, 30_000);
    alarmTimer.unref?.();

    // 6-hour live ETag pricing catalog refresh
    pricingTimer = setInterval(async () => {
      try {
        await worker.scheduled?.({}, env, {
          waitUntil(p) {
            void Promise.resolve(p).catch(() => {});
          },
        });
      } catch {
        // Ignore transient pricing refresh errors
      }
    }, WAL_CHECKPOINT_INTERVAL_MS);
    pricingTimer.unref?.();

    // 6-hour non-blocking PASSIVE WAL checkpoint for main DB and open DO handles
    walCheckpointTimer = setInterval(() => {
      try {
        d1.sqlite.exec("PRAGMA wal_checkpoint(PASSIVE);");
      } catch {
        // Ignore transient checkpoint errors
      }
      try {
        doNs.checkpointAll("PASSIVE");
      } catch {
        // Ignore transient DO checkpoint errors
      }
    }, WAL_CHECKPOINT_INTERVAL_MS);
    walCheckpointTimer.unref?.();
  }

  let closingPromise = null;
  const close = () => {
    if (closingPromise) return closingPromise;
    closingPromise = new Promise((done) => {
      if (alarmTimer) {
        clearInterval(alarmTimer);
        alarmTimer = null;
      }
      if (pricingTimer) {
        clearInterval(pricingTimer);
        pricingTimer = null;
      }
      if (walCheckpointTimer) {
        clearInterval(walCheckpointTimer);
        walCheckpointTimer = null;
      }
      let forceCloseTimer = setTimeout(() => {
        try {
          server.closeAllConnections?.();
        } catch {
          // Ignore closeAllConnections error
        }
      }, SHUTDOWN_FORCE_CLOSE_MS);
      forceCloseTimer.unref?.();
      try {
        server.closeIdleConnections?.();
      } catch {
        // Ignore closeIdleConnections error
      }
      const finalize = async () => {
        if (forceCloseTimer) {
          clearTimeout(forceCloseTimer);
          forceCloseTimer = null;
        }
        try {
          await doNs.runDueAlarms(Date.now(), true);
        } catch {
          // Best-effort final flush on shutdown
        }
        try {
          doNs.close();
        } catch {
          // Ignore close error
        }
        try {
          d1.close();
        } catch {
          // Ignore close error
        }
        done();
      };
      try {
        server.close(() => {
          void finalize();
        });
      } catch {
        void finalize();
      }
    });
    return closingPromise;
  };

  return await new Promise((resolveStart, rejectStart) => {
    server.once("error", rejectStart);
    server.listen(port, host, () => {
      const addr = server.address();
      const actualPort = typeof addr === "object" && addr ? addr.port : port;
      resolveStart({
        server,
        d1,
        doNs,
        env,
        port: actualPort,
        host,
        dashboardAdminToken: effectiveAdminToken,
        generatedAdminToken,
        runAlarmsNow: (force = true) => doNs.runDueAlarms(Date.now(), force),
        close,
      });
    });
  });
}

const isMain =
  Boolean(process.argv[1]) &&
  resolve(fileURLToPath(import.meta.url)).toLowerCase() ===
    resolve(process.argv[1]).toLowerCase();

if (isMain) {
  startNodeServer()
    .then((inst) => {
      console.log(
        `[agy-family-control] Node 22 SQLite hub listening on http://${inst.host}:${inst.port}`,
      );
      if (inst.generatedAdminToken) {
        console.log(
          "[agy-family-control] No persistent dashboard credential configured. Set DASHBOARD_ADMIN_TOKEN and restart for admin access.",
        );
      }
      const shutdown = async () => {
        await inst.close();
        process.exit(0);
      };
      process.on("SIGINT", shutdown);
      process.on("SIGTERM", shutdown);
    })
    .catch((err) => {
      console.error("[agy-family-control] Failed to start server:", err);
      process.exit(1);
    });
}

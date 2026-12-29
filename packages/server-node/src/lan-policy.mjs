import { BlockList, isIP } from "node:net";
import { isLanAddress, isLanAgentPath, isLanOrigin } from "../../core/src/lan-http.ts";

const LAN_EXTRA_AGENT_PATHS = new Set([
  "/api/v1/agent/refresh-jobs/claim",
  "/api/v1/agent/refresh-jobs/finish",
]);

// Enforce docs/lan-http.md TLS-only contract for chat, voting/grants, web handoff,
// device management/erasure, sessions, webhooks, and key-rotation endpoints over LAN HTTP.
const LAN_BLOCKED_DASHBOARD_PREFIXES = [
  "/api/v1/dashboard/chat",
  "/api/v1/dashboard/grants",
  "/api/v1/dashboard/handoff",
  "/api/v1/dashboard/devices",
  "/api/v1/dashboard/sessions",
  "/api/v1/dashboard/webhooks",
  "/api/v1/dashboard/keys",
  "/api/v1/dashboard/v2-keys",
  "/api/v1/dashboard/family-keys",
  "/api/v1/dashboard/member-pin",
  "/api/v1/dashboard/seat-claim",
  "/api/v1/dashboard/owner",
  "/api/v1/dashboard/admin/families",
  "/api/v1/dashboard/view-access",
  "/api/v1/dashboard/voting",
  "/api/v1/dashboard/voting-settings",
  "/api/v1/dashboard/ws",
  "/api/v1/dashboard/self-erase",
];

export function isLanDashboardBlockedPath(pathname) {
  return LAN_BLOCKED_DASHBOARD_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

// Match the direct peer, never a forwarding header. A Docker host port can differ from the container port.
export function lanPolicy(origin, clients) {
  if (!isLanOrigin(origin)) throw new Error("LAN_HTTP_ORIGIN must be a canonical private HTTP origin");
  const target = new URL(origin);
  const peers = new BlockList();
  for (const item of clients.split(",")) {
    const address = item.trim();
    if (!isLanAddress(address)) throw new Error("LAN_HTTP_CLIENTS requires explicit private client IPs");
    peers.addAddress(address, isIP(address) === 6 ? "ipv6" : "ipv4");
  }
  return (req, url) => {
    const address = req.socket.remoteAddress;
    // Preserve the loopback-only Docker health check, with no access to dashboard or agent data.
    if (address === "127.0.0.1" || address === "::ffff:127.0.0.1" || address === "::1") {
      return req.method === "GET" && (req.url === "/health" || req.url === "/healthz");
    }
    if (url.origin !== origin || req.headers.host !== target.host || !address ||
        Object.keys(req.headers).some(k => k === "forwarded" || k.startsWith("x-forwarded-") ||
          k === "x-real-ip" || k === "cf-connecting-ip")) return false;
    if ((url.pathname.startsWith("/api/v1/agent/") || url.pathname.startsWith("/api/v1/sync/")) &&
        !isLanAgentPath(url.pathname) && !LAN_EXTRA_AGENT_PATHS.has(url.pathname)) return false;
    if (url.pathname.startsWith("/api/v1/dashboard/") && isLanDashboardBlockedPath(url.pathname)) {
      return false;
    }
    return peers.check(address, isIP(address) === 6 ? "ipv6" : "ipv4");
  };
}

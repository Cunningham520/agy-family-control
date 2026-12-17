import { BlockList, isIP } from "node:net";
import { isLanAddress, isLanAgentPath, isLanOrigin } from "../../core/src/lan-http.ts";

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
      return req.method === "GET" && req.url === "/health";
    }
    if (url.origin !== origin || req.headers.host !== target.host || !address ||
        Object.keys(req.headers).some(k => k === "forwarded" || k.startsWith("x-forwarded-") ||
          k === "x-real-ip" || k === "cf-connecting-ip")) return false;
    if ((url.pathname.startsWith("/api/v1/agent/") || url.pathname.startsWith("/api/v1/sync/")) &&
        !isLanAgentPath(url.pathname)) return false;
    return peers.check(address, isIP(address) === 6 ? "ipv6" : "ipv4");
  };
}

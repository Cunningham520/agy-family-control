import { readFileSync } from "node:fs";
import { BlockList, isIP } from "node:net";
import { join } from "node:path";

// Never resolve a hostname for a plaintext exception. Only literal RFC 1918 and ULA addresses qualify.
const privateIps = new BlockList();
privateIps.addSubnet("10.0.0.0", 8);
privateIps.addSubnet("172.16.0.0", 12);
privateIps.addSubnet("192.168.0.0", 16);
privateIps.addSubnet("fc00::", 7, "ipv6");

export function isLanAddress(address: string): boolean {
  const version = isIP(address);
  if (version === 4) return privateIps.check(address);
  return version === 6 && !address.includes("%") && /^f[cd]/i.test(address) && privateIps.check(address, "ipv6");
}

export function isLanOrigin(origin: string): boolean {
  if (!URL.canParse(origin)) return false;
  const url = new URL(origin);
  return url.protocol === "http:" && url.port !== "0" && origin === url.origin &&
    isLanAddress(url.hostname.replace(/^\[|\]$/g, ""));
}

export function lanPermissionPath(dir: string, family: string): string {
  if (!/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i.test(family)) {
    throw new Error("Expected a family UUID");
  }
  return join(dir, "lan-http", family.toLowerCase() + ".origin");
}

// An invitation, a saved endpoint and a server response cannot grant permission.
export function approvedLanOrigin(dir: string, family?: string | null, endpoint?: string | null): string | undefined {
  if (!family || typeof endpoint !== "string" || !endpoint.startsWith("http://") || !isLanOrigin(endpoint)) return undefined;
  try {
    return readFileSync(lanPermissionPath(dir, family), "utf8").trim() === endpoint ? endpoint : undefined;
  } catch {
    return undefined;
  }
}

// Keep handoff, self-erasure, chat and other non-sync operations on TLS.
export function isLanAgentPath(path: string): boolean {
  return ["/api/v1/agent/enroll", "/api/v1/agent/enrollment-key", "/api/v1/agent/identity-probe",
    "/api/v1/agent/roster", "/api/v1/sync/pulse"].includes(path);
}

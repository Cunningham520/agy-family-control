#!/usr/bin/env node
// Local-only permission. Never accept a join URI, a passkey or a remote request here.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { BlockList, isIP } from "node:net";
import { dirname, join } from "node:path";
import { resolveCanonicalStateDir } from "../packages/cli/src/state.mjs";

const UUID_V4_RE = /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i;

function createFallbackLanHelpers() {
  // Identical canonical RFC 1918 & IPv6 ULA literal checks (works on Node 22.5-22.17 without --experimental-strip-types).
  const privateIps = new BlockList();
  privateIps.addSubnet("10.0.0.0", 8);
  privateIps.addSubnet("172.16.0.0", 12);
  privateIps.addSubnet("192.168.0.0", 16);
  privateIps.addSubnet("fc00::", 7, "ipv6");

  const isLanAddress = (address) => {
    const version = isIP(address);
    if (version === 4) return privateIps.check(address);
    return (
      version === 6 &&
      !address.includes("%") &&
      /^f[cd]/i.test(address) &&
      privateIps.check(address, "ipv6")
    );
  };

  const isLanOrigin = (origin) => {
    if (typeof origin !== "string" || !URL.canParse(origin)) return false;
    const url = new URL(origin);
    return (
      url.protocol === "http:" &&
      url.port !== "0" &&
      origin === url.origin &&
      isLanAddress(url.hostname.replace(/^\[|\]$/g, ""))
    );
  };

  const lanPermissionPath = (dir, family) => {
    if (typeof family !== "string" || !UUID_V4_RE.test(family)) {
      throw new Error("Expected a family UUID");
    }
    return join(dir, "lan-http", family.toLowerCase() + ".origin");
  };

  return { isLanOrigin, lanPermissionPath };
}

async function loadLanHelpers() {
  for (const specifier of [
    "../packages/core/dist/lan-http.js",
    "../packages/core/src/lan-http.ts",
  ]) {
    try {
      const mod = await import(specifier);
      if (
        typeof mod?.isLanOrigin === "function" &&
        typeof mod?.lanPermissionPath === "function"
      ) {
        return {
          isLanOrigin: mod.isLanOrigin,
          lanPermissionPath: mod.lanPermissionPath,
        };
      }
    } catch {
      // Fall through to next module candidate or pure-JS Node 22.5+ fallback
    }
  }
  return createFallbackLanHelpers();
}

const { isLanOrigin, lanPermissionPath } = await loadLanHelpers();

const [action, family, origin, extra] = process.argv.slice(2);
const dir =
  process.env.AGY_FC_DATA_DIR_OVERRIDE?.trim() ||
  process.env.AGY_FC_STATE_DIR?.trim() ||
  resolveCanonicalStateDir();
const file = lanPermissionPath(dir, family ?? "");
if (action === "revoke" && !origin) {
  rmSync(file, { force: true });
  console.log("LAN HTTP permission removed. Restart the client.");
} else if (action === "allow-insecure" && origin && !extra && isLanOrigin(origin)) {
  console.warn("HTTP: enrollment codes and metadata can be read, pages and responses can be modified.");
  console.warn("HTTP 明文传输可能泄露绑定码和元数据，页面及响应可被篡改。");
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  try {
    writeFileSync(file, origin + "\n", { flag: "wx", mode: 0o600 });
  } catch (error) {
    if (error.code !== "EEXIST" || readFileSync(file, "utf8").trim() !== origin) {
      throw new Error("Cannot grant permission. Revoke any previous origin for this family first.");
    }
  }
  console.log("LAN HTTP enabled only for the selected family and origin. Restart the client.");
} else {
  throw new Error("Expected allow-insecure <family UUID> <canonical private HTTP origin> or revoke <family UUID>");
}

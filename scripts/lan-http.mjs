#!/usr/bin/env node
// Local-only permission. Never accept a join URI, a passkey or a remote request here.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { resolveCanonicalStateDir } from "../packages/cli/src/state.mjs";
import { isLanOrigin, lanPermissionPath } from "../packages/core/src/lan-http.ts";

const [action, family, origin, extra] = process.argv.slice(2);
const dir = process.env.AGY_FC_DATA_DIR_OVERRIDE?.trim() || process.env.AGY_FC_STATE_DIR?.trim() || resolveCanonicalStateDir();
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

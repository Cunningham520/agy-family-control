import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { approvedLanOrigin, isLanOrigin, lanPermissionPath } from "../src/lan-http.ts";
import { sendAgentIdentityProbe } from "../src/sync-client.ts";
import { validateOutboundTargetUrl } from "../src/outbound-auditor.ts";
import { decodeJoinPackage, encodeJoinPackage } from "../src/join-package.ts";

test("LAN origins must be canonical private IP literals without alternate spellings or credentials", () => {
  for (const origin of ["http://10.0.0.4", "http://172.16.0.1:8787", "http://192.168.2.3:443",
    "http://[fc00::1]:9000", "http://[fdab:1234::3]"]) assert.ok(isLanOrigin(origin));
  for (const origin of ["http://172.32.0.1", "http://127.0.0.1", "http://169.254.169.254",
    "http://[::1]", "http://[fe80::1]", "http://[::ffff:192.168.0.2]", "http://[2001:db8::1]",
    "http://user@10.0.0.1", "http://10.0.0.1/", "http://10.0.0.1?x", "http://10.0.0.1#frag",
    "http://0xa000001", "http://10.1", "http://10.0.0.4:0", "http://lan.example.org", "ws://10.1.2.3"]) {
    assert.equal(isLanOrigin(origin), false, origin);
  }
});

test("an approval binds exactly one family to one origin and never authorizes other resources", t => {
  const dir = mkdtempSync(join(tmpdir(), "lan-permission-"));
  t.after(() => rmSync(dir, { recursive: true }));
  const id = crypto.randomUUID();
  const other = crypto.randomUUID();
  const origin = "http://192.168.10.9:8787";
  const file = lanPermissionPath(dir, id);
  const make = (familyId: string, endpointUrl = origin, dashboardUrl = endpointUrl) =>
    "agy-join://v1/" + Buffer.from(JSON.stringify({ v: 1, familyId, endpointUrl, dashboardUrl,
      enrollmentCode: "EXAMPLE-JOIN-CODE" })).toString("base64url");
  const decode = (raw: string) => decodeJoinPackage(raw, { lanHttpDataDir: dir });
  assert.throws(() => decode(make(id)));
  assert.throws(() => lanPermissionPath(dir, "../other"));
  mkdirSync(dirname(file));
  writeFileSync(file, origin);
  assert.equal(decode(make(id)).endpointUrl, origin);
  assert.throws(() => decodeJoinPackage(make(id), { allowLocalhostHttp: true }));
  assert.throws(() => decode(make(other)));
  assert.throws(() => decode(make(id, origin + "/agent")));
  assert.throws(() => decode(make(id, origin, "https://example.org")));
  assert.throws(() => decode(make(id, origin.replace("8787", "9876"))));
  assert.equal(approvedLanOrigin(dir, id, "https://example.org"), undefined);
  const secure = encodeJoinPackage({ familyId: other, endpointUrl: "https://example.org", enrollmentCode: "EXAMPLE-SECURE" });
  assert.equal(decode(secure).endpointUrl, "https://example.org");
  const target = (path: string) => validateOutboundTargetUrl(origin + path, { lanHttpOrigin: origin });
  assert.doesNotThrow(() => target("/api/v1/agent/identity-probe"));
  assert.doesNotThrow(() => target("/api/v1/sync/pulse"));
  assert.throws(() => target("/api/v1/dashboard/summary"));
  assert.throws(() => target("/api/v1/agent/web-handoff"));
  assert.throws(() => target("/api/v1/agent/roster?email=test"));
  rmSync(file);
  assert.equal(approvedLanOrigin(dir, id, origin), undefined);
  assert.throws(() => decode(make(id)));
});

test("revocation between retries stops the second signed request", async t => {
  const dir = mkdtempSync(join(tmpdir(), "lan-retry-"));
  t.after(() => rmSync(dir, { recursive: true }));
  const familyId = crypto.randomUUID();
  const file = lanPermissionPath(dir, familyId);
  const origin = "http://[fd12::7]:8787";
  mkdirSync(dirname(file));
  writeFileSync(file, origin);
  const pair = await crypto.subtle.generateKey("Ed25519", false, ["sign", "verify"]);
  assert.ok("privateKey" in pair);
  let calls = 0;
  await assert.rejects(sendAgentIdentityProbe({
    accountBlindId: "a".repeat(64),
    ctx: { deviceId: crypto.randomUUID(), familyId, hubApiBaseUrl: origin, lanHttpDataDir: dir,
      auditFilePath: join(dir, "audit.jsonl"), ed25519PrivateKey: pair.privateKey,
      fetchImpl: async (_url, init) => {
        assert.equal(init?.redirect, "error");
        calls++;
        rmSync(file);
        return new Response(null, { status: 503 });
      },
    },
  }), /HTTPS/);
  assert.equal(calls, 1);
});

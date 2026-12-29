import assert from "node:assert/strict";
import { createECDH, generateKeyPairSync } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { lanPolicy } from "../src/lan-policy.mjs";
import { startNodeServer } from "../src/server.mjs";

test("LAN requires explicit peers, direct connections and an exact host", async () => {
  const origin = "http://10.8.1.2:8787";
  for (const peers of ["", "0.0.0.0", "127.0.0.1", "10.2.1.3,example.org", "2001:db8::1", "fe80::1"]) {
    assert.throws(() => lanPolicy(origin, peers));
  }
  const accept = lanPolicy(origin, "10.8.1.3, fd00::2");
  const req = { method: "GET", socket: { remoteAddress: "10.8.1.3" }, headers: { host: "10.8.1.2:8787" }, url: "/" };
  const check = () => accept(req, new URL(origin));
  assert.ok(check());
  assert.ok(!accept(req, new URL(origin + "/api/v1/agent/self-erase")));
  for (const k of ["forwarded", "x-forwarded-host", "x-forwarded-for", "x-forwarded-proto", "x-real-ip"]) {
    req.headers[k] = "10.8.1.3";
    assert.ok(!check());
    delete req.headers[k];
  }
  req.headers.host = "10.8.1.2:8787,evil.example.org";
  assert.ok(!check());
  req.headers.host = "10.8.1.2:8787";
  req.socket.remoteAddress = "::ffff:10.8.1.3";
  assert.ok(check());
  req.socket.remoteAddress = "10.8.1.4";
  assert.ok(!check());
  req.socket.remoteAddress = "fd00::2";
  assert.ok(check());
  req.socket.remoteAddress = "127.0.0.1";
  assert.ok(!check());
  req.url = "/health";
  assert.ok(check());
  req.url = "/healthz";
  assert.ok(check());

  // Enforce TLS-only restriction on sensitive dashboard paths over LAN HTTP (#7 Medium fix)
  req.socket.remoteAddress = "10.8.1.3";
  req.url = "/";
  for (const blockedPath of [
    "/api/v1/dashboard/chat/rooms",
    "/api/v1/dashboard/chat/messages",
    "/api/v1/dashboard/grants",
    "/api/v1/dashboard/handoff",
    "/api/v1/dashboard/devices",
    "/api/v1/dashboard/sessions/revoke",
    "/api/v1/dashboard/webhooks",
    "/api/v1/dashboard/keys/rotate",
    "/api/v1/dashboard/v2-keys",
    "/api/v1/dashboard/v2-keys/rotate",
    "/api/v1/dashboard/family-keys",
    "/api/v1/dashboard/family-keys/rotate",
    "/api/v1/dashboard/member-pin",
    "/api/v1/dashboard/member-pin/reset",
    "/api/v1/dashboard/seat-claim",
    "/api/v1/dashboard/owner",
    "/api/v1/dashboard/owner/transfer",
    "/api/v1/dashboard/admin/families",
    "/api/v1/dashboard/admin/families/create",
    "/api/v1/dashboard/view-access",
    "/api/v1/dashboard/voting",
    "/api/v1/dashboard/voting-settings",
    "/api/v1/dashboard/ws",
    "/api/v1/dashboard/self-erase",
  ]) {
    assert.equal(
      accept(req, new URL(origin + blockedPath)),
      false,
      `Expected ${blockedPath} to be blocked over LAN HTTP`,
    );
  }
  for (const allowedPath of [
    "/api/v1/dashboard/summary",
    "/api/v1/dashboard/members",
    "/api/v1/dashboard/policies",
    "/api/v1/dashboard/policies/preview",
    "/api/v1/dashboard/adjustments/preview",
    "/api/v1/dashboard/adjustments/apply",
    "/api/v1/agent/refresh-jobs/claim",
    "/api/v1/agent/refresh-jobs/finish",
  ]) {
    assert.equal(
      accept(req, new URL(origin + allowedPath)),
      true,
      `Expected ${allowedPath} to be allowed for explicit LAN peer`,
    );
  }

  for (const overrides of [{ trustProxy: "true" }, { publicHost: "example.org" },
    { singleOriginMode: "false" }, { allowInsecureHttp: "true" }]) {
    await assert.rejects(startNodeServer({ dbPath: ":memory:", lanHttpOrigin: origin,
      lanHttpClients: "10.8.1.3", ...overrides }), /direct single-origin/);
  }
});

test("LAN HTTP crypto PKCS#8 ASN.1 DER parser accepts Chromium/Node, Firefox/OpenSSL, and Safari P-256 layouts and rejects invalid keys", () => {
  const dir = dirname(fileURLToPath(import.meta.url));
  const src = readFileSync(resolve(dir, "..", "lan-http", "crypto.mjs"), "utf8");
  const start = src.indexOf("function check(ok)");
  const end = src.indexOf("const encode =");
  assert.ok(start > 0 && end > start, "must find ASN.1 DER parser block in lan-http/crypto.mjs");
  assert.ok(
    src.includes('document.querySelector("main")?.prepend(warning)'),
    "warning strip must guard optional <main> via optional chaining",
  );

  const hexToBytes = (h) => Uint8Array.from(Buffer.from(h, "hex"));
  const equalBytes = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
  const p256 = {
    utils: {
      isValidSecretKey: (s) => {
        if (s.length !== 32) return false;
        const n = BigInt("0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551");
        const v = BigInt("0x" + Buffer.from(s).toString("hex"));
        return v >= 1n && v < n;
      },
    },
    getPublicKey: (secret, compressed) => {
      const e = createECDH("prime256v1");
      e.setPrivateKey(Buffer.from(secret));
      return new Uint8Array(e.getPublicKey(null, compressed ? "compressed" : "uncompressed"));
    },
  };

  const factory = new Function(
    "hexToBytes",
    "equalBytes",
    "p256",
    `${src.slice(start, end)}\nreturn { parseP256Pkcs8PrivateKey, pkcs8, pubTag };`,
  );
  const { parseP256Pkcs8PrivateKey, pkcs8, pubTag } = factory(hexToBytes, equalBytes, p256);

  const nodeEc = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const nodeDer = new Uint8Array(nodeEc.privateKey.export({ format: "der", type: "pkcs8" }));
  const secret = parseP256Pkcs8PrivateKey(nodeDer);
  assert.equal(secret.length, 32);

  const pub = p256.getPublicKey(secret, false);
  const concat = (...arrs) => {
    const out = new Uint8Array(arrs.reduce((s, a) => s + a.length, 0));
    let o = 0;
    for (const a of arrs) {
      out.set(a, o);
      o += a.length;
    }
    return out;
  };
  const derLen = (n) => (n < 128 ? [n] : [0x81, n]);
  const derTlv = (tag, body) => new Uint8Array([tag, ...derLen(body.length), ...body]);

  // Chromium / Node 138-byte PKCS#8
  const der138 = concat(pkcs8, secret, pubTag, pub);
  assert.equal(der138.length, 138);
  assert.deepEqual(parseP256Pkcs8PrivateKey(der138), secret);

  const algId = hexToBytes("301306072a8648ce3d020106082a8648ce3d030107");
  const oidP256 = hexToBytes("06082a8648ce3d030107");
  const ecVer = new Uint8Array([0x02, 0x01, 0x01]);
  const privOctet = derTlv(0x04, secret);
  const opt0 = derTlv(0xa0, oidP256);
  const opt1 = derTlv(0xa1, derTlv(0x03, concat(new Uint8Array([0x00]), pub)));

  // Firefox / OpenSSL 150-byte PKCS#8 ([0] OID + [1] publicKey)
  const derFirefox = derTlv(
    0x30,
    concat(new Uint8Array([0x02, 0x01, 0x00]), algId, derTlv(0x04, derTlv(0x30, concat(ecVer, privOctet, opt0, opt1)))),
  );
  assert.equal(derFirefox.length, 150);
  assert.deepEqual(parseP256Pkcs8PrivateKey(derFirefox), secret);

  // Safari / RFC 5915 minimal 67-byte PKCS#8 (no optional [0] or [1])
  const derSafari = derTlv(
    0x30,
    concat(new Uint8Array([0x02, 0x01, 0x00]), algId, derTlv(0x04, derTlv(0x30, concat(ecVer, privOctet)))),
  );
  assert.equal(derSafari.length, 67);
  assert.deepEqual(parseP256Pkcs8PrivateKey(derSafari), secret);

  // Rejects mismatched embedded public key in [1]
  const badPub = new Uint8Array(pub);
  badPub[5] ^= 0xff;
  const badOpt1 = derTlv(0xa1, derTlv(0x03, concat(new Uint8Array([0x00]), badPub)));
  const derBadPub = derTlv(
    0x30,
    concat(new Uint8Array([0x02, 0x01, 0x00]), algId, derTlv(0x04, derTlv(0x30, concat(ecVer, privOctet, badOpt1)))),
  );
  assert.throws(() => parseP256Pkcs8PrivateKey(derBadPub));

  // Rejects non-P-256 (P-384) PKCS#8 key
  const p384 = new Uint8Array(
    generateKeyPairSync("ec", { namedCurve: "secp384r1" }).privateKey.export({ format: "der", type: "pkcs8" }),
  );
  assert.throws(() => parseP256Pkcs8PrivateKey(p384));
});

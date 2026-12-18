import assert from "node:assert/strict";
import test from "node:test";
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
  for (const overrides of [{ trustProxy: "true" }, { publicHost: "example.org" },
    { singleOriginMode: "false" }, { allowInsecureHttp: "true" }]) {
    await assert.rejects(startNodeServer({ dbPath: ":memory:", lanHttpOrigin: origin,
      lanHttpClients: "10.8.1.3", ...overrides }), /direct single-origin/);
  }
});

import assert from "node:assert/strict";
import { it } from "node:test";
import { startNodeServer } from "../src/server.mjs";

it("serves the optional star field from the dashboard origin, with CSP and ETags", async () => {
  const server = await startNodeServer({
    port: 0,
    host: "127.0.0.1",
    publicHost: "127.0.0.1",
    dbPath: ":memory:",
    disableBackgroundJobs: true,
  });
  try {
    const origin = `http://127.0.0.1:${server.port}`;
    const page = await (await fetch(origin)).text();
    assert.match(page, /<canvas id="th-dust" aria-hidden="true" hidden/);
    assert.doesNotMatch(page, /<script[^>]+tide-motion/);
    const script = await (await fetch(origin + "/app.js")).text();
    assert.match(script, /import\(["']\/tide-motion\.js["']\)/);
    assert.match(script, /prefers-reduced-motion/);
    const url = origin + "/tide-motion.js";
    const res = await fetch(url);
    assert.equal(res.status, 200);
    assert.match(res.headers.get("content-type"), /application\/javascript/);
    assert.match(
      res.headers.get("content-security-policy"),
      /script-src 'self'/
    );
    const source = await res.text();
    assert.match(source, /startSky/);
    assert.match(source, /three\.js authors/i);
    const etag = res.headers.get("etag");
    assert.ok(etag);
    const cached = await fetch(url, { headers: { "If-None-Match": etag } });
    assert.equal(cached.status, 304);
  } finally {
    await server.close();
  }
});

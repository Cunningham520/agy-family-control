import assert from "node:assert/strict";
import { test } from "node:test";
import { createNodeFamilyHubNamespace } from "../src/do-sqlite.mjs";

test("NodeDurableObjectEntry serializes concurrent fetch() and runDueAlarms() per DO actor and recovers from rejections", async () => {
  const events = [];
  let inFlight = 0;
  let maxConcurrent = 0;

  class MockActorDO {
    constructor(state) {
      this.state = state;
      this.state.storage.setAlarm(1);
      this.failNextAlarm = false;
    }

    async fetch(req) {
      const id = new URL(req.url).searchParams.get("id");
      inFlight += 1;
      maxConcurrent = Math.max(maxConcurrent, inFlight);
      events.push(`start:fetch:${id}`);
      await new Promise((r) => setTimeout(r, 15));
      events.push(`end:fetch:${id}`);
      inFlight -= 1;
      if (id === "boom") {
        throw new Error("simulated_fetch_error");
      }
      return Response.json({ id });
    }

    async alarm() {
      inFlight += 1;
      maxConcurrent = Math.max(maxConcurrent, inFlight);
      events.push("start:alarm");
      await new Promise((r) => setTimeout(r, 15));
      events.push("end:alarm");
      inFlight -= 1;
      if (this.failNextAlarm) {
        this.failNextAlarm = false;
        throw new Error("simulated_alarm_error");
      }
    }
  }

  const ns = await createNodeFamilyHubNamespace({
    dataDir: ":memory:",
    FamilyHubDOClass: MockActorDO,
  });
  try {
    const stub = ns.get(ns.idFromName("fam-serial"));
    const [r1, r2, alarmRan, r3] = await Promise.all([
      stub.fetch("https://do.internal/pulse?id=1"),
      stub.fetch("https://do.internal/pulse?id=2"),
      ns.runDueAlarms(Date.now(), false),
      stub.fetch("https://do.internal/pulse?id=3"),
    ]);

    assert.equal((await r1.json()).id, "1");
    assert.equal((await r2.json()).id, "2");
    assert.equal(alarmRan, 1);
    assert.equal((await r3.json()).id, "3");
    assert.equal(
      maxConcurrent,
      1,
      `Expected strictly serialized single-actor execution, got maxConcurrent=${maxConcurrent}`,
    );
    assert.deepEqual(events, [
      "start:fetch:1",
      "end:fetch:1",
      "start:fetch:2",
      "end:fetch:2",
      "start:alarm",
      "end:alarm",
      "start:fetch:3",
      "end:fetch:3",
    ]);

    // Verify rejected fetch() and alarm() NEVER poison the per-DO mutex gate
    const entry = ns.entries.get("fam-serial");
    entry.instance.failNextAlarm = true;
    await assert.rejects(
      stub.fetch("https://do.internal/pulse?id=boom"),
      /simulated_fetch_error/,
    );
    await assert.rejects(
      ns.runDueAlarms(Date.now(), true),
      /simulated_alarm_error/,
    );
    const recovered = await stub.fetch("https://do.internal/pulse?id=after-err");
    assert.equal((await recovered.json()).id, "after-err");
  } finally {
    ns.close();
  }
});

test("NodeDurableObjectEntry runs waitUntil() OUTSIDE runExclusive gate and self-cleans settled background tasks", async () => {
  const timeline = [];
  let releaseWebhook;
  const webhookDone = new Promise((resolve) => {
    releaseWebhook = resolve;
  });

  class SlowWebhookDO {
    constructor(state) {
      this.state = state;
      this.state.storage.setAlarm(1);
    }

    async fetch(req) {
      const id = new URL(req.url).searchParams.get("id");
      timeline.push(`fetch:${id}`);
      if (id === "bg-self-clean") {
        this.state.waitUntil(Promise.resolve("done"));
      }
      return Response.json({ id });
    }

    async alarm() {
      timeline.push("alarm:start");
      this.state.waitUntil(
        webhookDone.then(() => {
          timeline.push("webhook:done");
        }),
      );
      await new Promise((r) => setTimeout(r, 10));
      timeline.push("alarm:end");
    }
  }

  const ns = await createNodeFamilyHubNamespace({
    dataDir: ":memory:",
    FamilyHubDOClass: SlowWebhookDO,
  });
  try {
    const stub = ns.get(ns.idFromName("fam-webhook"));
    const entry = ns.entries.get("fam-webhook");

    // Start alarm (which schedules a blocked webhook in waitUntil)
    const alarmPromise = ns.runDueAlarms(Date.now(), false);
    // Concurrent fetch queued right behind alarm MUST NOT wait for webhookDone!
    const fetchRes = await stub.fetch("https://do.internal/pulse?id=during-webhook");
    assert.equal((await fetchRes.json()).id, "during-webhook");
    assert.deepEqual(timeline, ["alarm:start", "alarm:end", "fetch:during-webhook"]);

    // Now let the slow webhook finish so runDueAlarms resolves cleanly
    releaseWebhook();
    assert.equal(await alarmPromise, 1);
    assert.deepEqual(timeline, [
      "alarm:start",
      "alarm:end",
      "fetch:during-webhook",
      "webhook:done",
    ]);
    assert.equal(entry.waitUntils.size, 0);

    // Fetch-only waitUntil must self-clean without requiring an alarm
    await stub.fetch("https://do.internal/pulse?id=bg-self-clean");
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(entry.waitUntils.size, 0);
  } finally {
    ns.close();
  }
});

test("NodeDurableObjectEntry force=true shutdown alarm queues behind an in-flight alarm instead of short-circuiting", async () => {
  const events = [];
  let inFlight = 0;
  let maxConcurrent = 0;
  let alarmCount = 0;

  class ShutdownBarrierDO {
    constructor(state) {
      this.state = state;
      this.state.storage.setAlarm(1);
    }

    async fetch(req) {
      const id = new URL(req.url).searchParams.get("id");
      inFlight += 1;
      maxConcurrent = Math.max(maxConcurrent, inFlight);
      events.push(`fetch:${id}`);
      await new Promise((r) => setTimeout(r, 10));
      inFlight -= 1;
      return Response.json({ id });
    }

    async alarm() {
      const n = ++alarmCount;
      inFlight += 1;
      maxConcurrent = Math.max(maxConcurrent, inFlight);
      events.push(`alarm:${n}:start`);
      await new Promise((r) => setTimeout(r, 35));
      events.push(`alarm:${n}:end`);
      inFlight -= 1;
    }
  }

  const ns = await createNodeFamilyHubNamespace({
    dataDir: ":memory:",
    FamilyHubDOClass: ShutdownBarrierDO,
  });
  try {
    const stub = ns.get(ns.idFromName("fam-shutdown"));
    // Start periodic alarm (force=false), queue a fetch behind it, then immediately invoke force=true shutdown flush
    const periodicPromise = ns.runDueAlarms(Date.now(), false);
    // Let periodic alarm enter runExclusive and set runningAlarm=true
    await new Promise((r) => setTimeout(r, 5));
    const queuedFetch = stub.fetch("https://do.internal/pulse?id=last-write");
    const shutdownFlush = ns.runDueAlarms(Date.now(), true);

    const [periodicRan, fetchRes, shutdownRan] = await Promise.all([
      periodicPromise,
      queuedFetch,
      shutdownFlush,
    ]);
    assert.equal(periodicRan, 1);
    assert.equal((await fetchRes.json()).id, "last-write");
    assert.equal(
      shutdownRan,
      1,
      "force=true shutdown alarm MUST wait behind runningAlarm and execute final flush",
    );
    assert.equal(maxConcurrent, 1);
    assert.deepEqual(events, [
      "alarm:1:start",
      "alarm:1:end",
      "fetch:last-write",
      "alarm:2:start",
      "alarm:2:end",
    ]);
  } finally {
    ns.close();
  }
});

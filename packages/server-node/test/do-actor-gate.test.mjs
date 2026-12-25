import assert from "node:assert/strict";
import { test } from "node:test";
import { createNodeFamilyHubNamespace } from "../src/do-sqlite.mjs";

test("NodeDurableObjectEntry serializes concurrent fetch() and runDueAlarms() per DO actor", async () => {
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

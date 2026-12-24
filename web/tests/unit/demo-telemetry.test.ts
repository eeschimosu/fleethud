import assert from "node:assert/strict";
import { test } from "node:test";
import { FLEET_SCENARIOS } from "../../src/data/fleetFixtures.ts";
import * as demo from "../../src/lib/demo-telemetry.ts";

const TEN_MINUTES_OF_READINGS = 300;

test("the first paint shows the fixtures unchanged", () => {
  for (const scenario of Object.values(FLEET_SCENARIOS)) {
    scenario.hosts.forEach((host, i) => {
      assert.equal(demo.readingAt(host.cpu, i + 1, 0), host.cpu);
      assert.deepEqual(demo.rollingHistory(host.history, host.cpu, i + 1, 0), host.history);
    });
    for (const quota of scenario.quotas) {
      assert.equal(demo.formatRemaining(demo.secondsLeft(quota.resetsIn, 0)), quota.resetsIn);
    }
  }
});

test('"All green" stays green while the readings move', () => {
  FLEET_SCENARIOS.healthy.hosts.forEach((host, i) => {
    const seen = new Set<number>();
    for (let r = 0; r < TEN_MINUTES_OF_READINGS; r++) {
      const cpu = demo.readingAt(host.cpu, i + 1, r);
      const ram = demo.readingAt(host.ram, i + 5, r);
      assert.ok(cpu < 74 && ram < 74, `${host.name} turned amber at reading ${r}`);
      seen.add(cpu);
    }
    assert.ok(seen.size > 4, `${host.name} barely moves`);
  });
});

test("the chart scrolls, and its newest point is the number on screen", () => {
  const past = [10, 20, 30, 40];
  assert.deepEqual(demo.rollingHistory(past, 40, 1, 1), [20, 30, 40, demo.readingAt(40, 1, 1)]);
  for (const r of [2, 3, 4, 5, 90]) {
    const now = demo.rollingHistory(past, 40, 1, r);
    assert.equal(now.length, past.length);
    assert.equal(now.at(-1), demo.readingAt(40, 1, r));
    assert.deepEqual(now.slice(0, -1), demo.rollingHistory(past, 40, 1, r - 1).slice(1));
  }
});

test("countdown, rows and clock follow the same seconds, and stop at zero", () => {
  assert.equal(demo.formatCountdown(demo.secondsLeft("1h 42m", 0)), "1:42:18");
  assert.equal(demo.formatCountdown(demo.secondsLeft("1h 42m", 19)), "1:41:59");
  assert.equal(demo.formatRemaining(demo.secondsLeft("1h 42m", 19)), "1h 41m");
  assert.equal(demo.secondsLeft("55m", 99_999), 0);
  assert.deepEqual(demo.demoClock(59), { hour: 9, minute: "41" });
  assert.deepEqual(demo.demoClock(19 * 60), { hour: 10, minute: "00" });
});

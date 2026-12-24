import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import {
  buildSetup,
  type ConnectMethod,
  fleetFile,
  type InstallMethod,
} from "../../src/lib/fleet-setup.ts";
import * as sim from "../../src/lib/fleet-sim.ts";
import * as fleet from "../../src/lib/fleet-spec.ts";

const METHODS: InstallMethod[] = ["brew", "nix", "ssh"];
const CONNECTS: ConnectMethod[] = ["tunnel", "tailscale"];
const linuxOnly: fleet.FleetSpec = {
  machines: [{ kind: "server", name: "server-01" }],
  claude: 1,
  codex: 1,
};
const run = (state: sim.SimState, minutes: number) => {
  let s = state;
  for (let i = 0; i < minutes; i++) s = sim.step(s);
  return s;
};

test("a share link survives the round trip", () => {
  assert.deepEqual(
    fleet.decodeFleet(`#${fleet.encodeFleet(fleet.DEFAULT_FLEET)}`),
    fleet.DEFAULT_FLEET,
  );
});

test("a hostile share link cannot reach the shell snippets", () => {
  const spec = fleet.decodeFleet(
    "#fleet=gpu:$(rm+-rf+~);evil`id`,constructor:x,mini:a,mini:a&ai=99.-4",
  );
  assert.ok(spec);
  assert.deepEqual(
    spec.machines.map((m) => m.kind),
    ["gpu", "mini", "mini"],
  );
  for (const m of spec.machines) assert.match(m.name, /^[a-z0-9]+(-[a-z0-9]+)*$/);
  assert.equal(new Set(spec.machines.map((m) => m.name)).size, 3);
  assert.deepEqual([spec.claude, spec.codex], [3, 0]);
  const text = JSON.stringify(
    buildSetup(spec, { method: "ssh", connect: "tailscale", tailnet: "x.ts.net; rm" }),
  );
  assert.ok(!text.includes("$(rm") && !text.includes("; rm"));
  assert.equal(fleet.decodeFleet("#pricing"), null);
  assert.equal(fleet.decodeFleet("#fleet=toaster:x"), null);
});

test("adding stops at the limit and never repeats a name", () => {
  let spec = fleet.DEFAULT_FLEET;
  for (let i = 0; i < 12; i++) spec = fleet.addMachine(spec, "gpu");
  assert.equal(spec.machines.length, fleet.MAX_MACHINES);
  assert.equal(new Set(spec.machines.map((m) => m.name)).size, fleet.MAX_MACHINES);
  assert.equal(spec.machines[4].name, "gpu-02");
});

test("a memory leak warns, turns critical, then takes the machine down", () => {
  let s = sim.leakMemory(sim.createSim(fleet.DEFAULT_FLEET), "server-01");
  const seen = new Set<string>();
  for (let i = 0; i < 30; i++) {
    s = sim.step(s);
    for (const a of sim.alertsOf(s))
      if (a.id.startsWith("server-01")) seen.add(`${a.id}:${a.severity}`);
  }
  for (const want of [
    "server-01-ram:warning",
    "server-01-ram:critical",
    "server-01-offline:critical",
  ]) {
    assert.ok(seen.has(want), `missing ${want}`);
  }
  assert.equal(sim.restart(s, "server-01").machines[2].online, true);
});

test("a burnt quota runs out and comes back after its reset", () => {
  const start = sim.burnQuota(sim.createSim(fleet.DEFAULT_FLEET));
  const drained = run(start, 20);
  assert.equal(drained.accounts[0].used, 100);
  assert.ok(sim.alertsOf(drained).some((a) => a.id === "claude-1" && a.severity === "critical"));
  assert.ok(run(drained, 90).accounts[0].used < 20);
});

test("a quiet fleet raises no alert for the first hour", () => {
  let s = sim.createSim(fleet.DEFAULT_FLEET);
  for (let i = 0; i < 60; i++) {
    s = sim.step(s);
    assert.deepEqual(sim.alertsOf(s), [], `minute ${i}`);
  }
});

test("renaming or removing a machine keeps the others as they were", () => {
  const spec = fleet.DEFAULT_FLEET;
  const s = sim.unplug(run(sim.createSim(spec), 5), "studio-01");
  const renamed = spec.machines.map((m, i) => (i === 1 ? { ...m, name: "tower" } : m));
  assert.equal(sim.reconcile(s, { ...spec, machines: renamed }).machines[1].online, false);
  const removed = sim.reconcile(s, { ...spec, machines: spec.machines.slice(1) });
  assert.deepEqual(removed.machines, s.machines.slice(1));
});

test("every shell step parses, for every method, connection and fleet shape", () => {
  for (const spec of [fleet.DEFAULT_FLEET, linuxOnly]) {
    for (const method of METHODS) {
      for (const connect of CONNECTS) {
        const steps = buildSetup(spec, { method, connect });
        assert.equal(steps.at(-1)?.title, "Connect the app");
        for (const s of steps) {
          assert.ok(!/undefined|\[object/.test(s.code), s.code);
          const isShell = /^(brew|cat|git|ssh|tailscale)/.test(s.code);
          if (isShell) execFileSync("bash", ["-n"], { input: s.code });
          if (s.where.endsWith(".json")) JSON.parse(s.code);
        }
      }
    }
  }
});

// The collector itself judges the file the site hands out.
test(
  "fleethud-agent accepts every generated fleet file",
  { skip: spawnSync("go", ["version"]).status !== 0 && "Go is not installed" },
  () => {
    const dir = mkdtempSync(path.join(tmpdir(), "fleethud-"));
    const agent = path.join(dir, "agent");
    execFileSync("go", ["build", "-o", agent, "./cmd/fleethud-agent"], {
      env: { ...process.env, CGO_ENABLED: "0" },
      cwd: path.resolve(import.meta.dirname, "../../../agent"),
    });
    for (const spec of [fleet.DEFAULT_FLEET, linuxOnly]) {
      for (const connect of CONNECTS) {
        const file = path.join(dir, `${spec.machines.length}-${connect}.json`);
        writeFileSync(file, JSON.stringify(fleetFile(spec, { method: "brew", connect })));
        const out = execFileSync(agent, ["--check", "--fleet-file", file], { encoding: "utf8" });
        assert.equal(out, `ok: ${spec.machines[0].name} with ${spec.machines.length - 1} peers\n`);
      }
    }
  },
);

test(
  "the Nix steps are valid Nix",
  { skip: spawnSync("nix-instantiate", ["--version"]).status !== 0 && "Nix is not installed" },
  () => {
    for (const spec of [fleet.DEFAULT_FLEET, linuxOnly]) {
      for (const s of buildSetup(spec, { method: "nix", connect: "tunnel" })) {
        if (s.code.startsWith("services."))
          execFileSync("nix-instantiate", ["--parse", "-"], { input: `{ ${s.code} }` });
      }
    }
  },
);

import { type FleetSpec, type MachineKind, MACHINE_TYPES } from "./fleet-spec.ts";

/** Defaults of AlertRuleSet in FleetHUDKit: the playground warns exactly when the app would. */
export const DEFAULT_RULES = {
  cpuWarning: 85,
  ramWarning: 80,
  ramCritical: 92,
  diskWarning: 82,
  diskCritical: 92,
  quotaWarning: 75,
  quotaCritical: 90,
} as const;

export interface SimMachine {
  name: string;
  kind: MachineKind;
  online: boolean;
  /** Simulated minutes since it stopped answering. */
  silentFor: number;
  leaking: boolean;
  cpu: number;
  ram: number;
  disk: number;
  gpu: number | null;
  history: number[];
}

export interface SimAccount {
  id: string;
  label: string;
  used: number;
  resetsIn: number;
  burning: boolean;
}

export interface SimEvent {
  at: number;
  text: string;
  tone: "ok" | "warn" | "crit";
}

export interface SimState {
  minute: number;
  seed: number;
  machines: SimMachine[];
  accounts: SimAccount[];
  events: SimEvent[];
}

export interface SimAlert {
  id: string;
  severity: "warning" | "critical";
  text: string;
}

const QUOTA_WINDOW = 300;
const START_MINUTE = 23 * 60 + 40;

const clamp = (v: number, min = 0, max = 100) => Math.min(max, Math.max(min, v));

/** mulberry32: small and seeded, so the same fleet always plays out the same way. */
function random(seed: number): [value: number, next: number] {
  const next = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(next ^ (next >>> 15), 1 | next);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return [((t ^ (t >>> 14)) >>> 0) / 4294967296, next];
}

function newMachine(name: string, kind: MachineKind): SimMachine {
  const { cpu, ram, disk, hasGpu } = MACHINE_TYPES[kind];
  return {
    name,
    kind,
    online: true,
    silentFor: 0,
    leaking: false,
    cpu,
    ram,
    disk,
    gpu: hasGpu ? 64 : null,
    history: Array.from({ length: 16 }, () => cpu),
  };
}

function accountsFor(spec: FleetSpec, before: SimAccount[] = []): SimAccount[] {
  const make = (provider: string, count: number, used: number[], firstReset: number) =>
    Array.from({ length: count }, (_, i) => {
      const id = `${provider.toLowerCase()}-${i + 1}`;
      const label = count > 1 ? `${provider} ${"ABC"[i]}` : provider;
      const kept = before.find((a) => a.id === id);
      if (kept) return { ...kept, label };
      return { id, label, used: used[i], resetsIn: firstReset + i * 61, burning: false };
    });
  return [
    ...make("Claude", spec.claude, [64, 28, 41], 102),
    ...make("Codex", spec.codex, [46, 32, 18], 137),
  ];
}

export function createSim(spec: FleetSpec): SimState {
  return {
    minute: START_MINUTE,
    seed: 20261224,
    machines: spec.machines.map((m) => newMachine(m.name, m.kind)),
    accounts: accountsFor(spec),
    events: [],
  };
}

/** Follow an edited fleet without losing what is already happening to the machines that stay.
 * A renamed machine keeps its place, so position is the fallback when the name is new. */
export function reconcile(state: SimState, spec: FleetSpec): SimState {
  const sameSize = spec.machines.length === state.machines.length;
  return {
    ...state,
    machines: spec.machines.map((m, i) => {
      const kept =
        state.machines.find((x) => x.name === m.name && x.kind === m.kind) ??
        (sameSize && state.machines[i].kind === m.kind ? state.machines[i] : undefined);
      return kept ? { ...kept, name: m.name } : newMachine(m.name, m.kind);
    }),
    accounts: accountsFor(spec, state.accounts),
  };
}

const say = (state: SimState, text: string, tone: SimEvent["tone"]): SimState => ({
  ...state,
  events: [{ at: state.minute, text, tone }, ...state.events].slice(0, 5),
});

const patchMachine = (state: SimState, name: string, patch: Partial<SimMachine>): SimState => ({
  ...state,
  machines: state.machines.map((m) => (m.name === name ? { ...m, ...patch } : m)),
});

export function leakMemory(state: SimState, name: string): SimState {
  const next = patchMachine(state, name, { leaking: true });
  return say(next, `A test run on ${name} starts eating memory.`, "warn");
}

export function unplug(state: SimState, name: string): SimState {
  const next = patchMachine(state, name, { online: false, silentFor: 0, leaking: false });
  return say(next, `${name} stopped answering. Its units are unverified.`, "crit");
}

export function restart(state: SimState, name: string): SimState {
  const machine = state.machines.find((m) => m.name === name);
  if (!machine) return state;
  const next = patchMachine(state, name, newMachine(name, machine.kind));
  return say(next, `${name} is back and answering.`, "ok");
}

/** The fullest account that is not already burning, which is where a pile-on hurts most. */
export function nextToBurn(state: SimState): SimAccount | undefined {
  return state.accounts
    .filter((a) => !a.burning && a.used < 100)
    .sort((a, b) => b.used - a.used)[0];
}

export function burnQuota(state: SimState): SimState {
  const target = nextToBurn(state);
  if (!target) return state;
  const accounts = state.accounts.map((a) => (a === target ? { ...a, burning: true } : a));
  return say({ ...state, accounts }, `Six more lanes pile onto ${target.label}.`, "warn");
}

/** One simulated minute. */
export function step(state: SimState): SimState {
  let seed = state.seed;
  const noise = (size: number) => {
    const [value, following] = random(seed);
    seed = following;
    return (value * 2 - 1) * size;
  };
  const news: Array<[string, SimEvent["tone"]]> = [];

  const machines = state.machines.map((m) => {
    if (!m.online) return { ...m, silentFor: m.silentFor + 1 };
    const rest = MACHINE_TYPES[m.kind];
    const cpu = clamp(m.cpu + ((m.leaking ? 88 : rest.cpu) - m.cpu) * 0.3 + noise(6), 2, 99);
    const ram = m.leaking
      ? clamp(m.ram + 2.4 + noise(0.8))
      : clamp(m.ram + (rest.ram - m.ram) * 0.2 + noise(1.2), 5, 99);
    if (ram >= 99.5) {
      news.push([`${m.name} ran out of memory and stopped answering.`, "crit"]);
      return { ...m, online: false, silentFor: 0, leaking: false };
    }
    const gpu = m.gpu === null ? null : clamp(m.gpu + (78 - m.gpu) * 0.15 + noise(9));
    return { ...m, cpu, ram, gpu, history: [...m.history.slice(1), cpu] };
  });

  const lanes = machines.reduce((n, m) => n + (m.online ? MACHINE_TYPES[m.kind].lanes : 0), 0);
  const everyday = (lanes / Math.max(1, state.accounts.length)) * 0.08;
  const accounts = state.accounts.map((a) => {
    if (a.resetsIn <= 1) {
      news.push([`${a.label} reset. A full window again.`, "ok"]);
      return { ...a, used: 0, resetsIn: QUOTA_WINDOW, burning: false };
    }
    const used = clamp(a.used + (a.burning ? 2.6 : everyday));
    if (used >= 100 && a.used < 100) {
      news.push([`${a.label} is used up. Its lanes wait for the reset.`, "crit"]);
    }
    return { ...a, used, resetsIn: a.resetsIn - 1, burning: a.burning && used < 100 };
  });

  const next = { ...state, minute: state.minute + 1, seed, machines, accounts };
  return news.reduce<SimState>((s, [text, tone]) => say(s, text, tone), next);
}

export function alertsOf(state: SimState): SimAlert[] {
  const R = DEFAULT_RULES;
  const alerts: SimAlert[] = [];
  const check = (id: string, value: number, warning: number, critical: number, text: string) => {
    if (value >= warning) {
      alerts.push({ id, severity: value >= critical ? "critical" : "warning", text });
    }
  };
  for (const m of state.machines) {
    if (!m.online) {
      const text = `${m.name} is offline, last seen ${Math.max(1, m.silentFor)} min ago`;
      alerts.push({ id: `${m.name}-offline`, severity: "critical", text });
      continue;
    }
    const [cpu, ram, disk] = [Math.round(m.cpu), Math.round(m.ram), Math.round(m.disk)];
    check(`${m.name}-ram`, ram, R.ramWarning, R.ramCritical, `${m.name} RAM at ${ram}%`);
    check(`${m.name}-cpu`, cpu, R.cpuWarning, Infinity, `${m.name} CPU at ${cpu}%`);
    check(`${m.name}-disk`, disk, R.diskWarning, R.diskCritical, `${m.name} disk at ${disk}%`);
  }
  for (const a of state.accounts) {
    const used = Math.floor(a.used);
    const text = `${a.label} at ${used}%, resets in ${duration(a.resetsIn)}`;
    check(a.id, used, R.quotaWarning, R.quotaCritical, text);
  }
  const rank = (a: SimAlert) => (a.severity === "critical" ? 0 : 1);
  return alerts.sort((x, y) => rank(x) - rank(y));
}

export function duration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  return h > 0 ? `${h}h ${minutes % 60}m` : `${minutes}m`;
}

export function clock(minute: number): string {
  const m = minute % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

/** The fleet a visitor builds in the playground. Pure data, shared by the simulator, the setup
 * generator, the share link and the MCP tool. */

export type MachineKind = "macbook" | "studio" | "mini" | "server" | "gpu" | "pi";

export interface MachineType {
  label: string;
  baseName: string;
  role: string;
  os: "macos" | "linux";
  spec: string;
  hasGpu: boolean;
  /** Resting load in percent, and the agent lanes it usually runs. */
  cpu: number;
  ram: number;
  disk: number;
  lanes: number;
}

const type = (
  label: string,
  baseName: string,
  role: string,
  os: "macos" | "linux",
  spec: string,
  [cpu, ram, disk, lanes]: [number, number, number, number],
  hasGpu = false,
): MachineType => ({ label, baseName, role, os, spec, hasGpu, cpu, ram, disk, lanes });

export const MACHINE_TYPES: Record<MachineKind, MachineType> = {
  macbook: type("MacBook Pro", "macbook", "Primary Mac", "macos", "48 GB", [31, 58, 51, 1]),
  studio: type("Mac Studio", "studio", "Build Mac", "macos", "128 GB", [44, 46, 38, 2]),
  mini: type("Mac mini", "mini", "CI runner", "macos", "32 GB", [39, 61, 63, 1]),
  server: type("Linux server", "server", "Agent runner", "linux", "64 GB", [52, 64, 47, 2]),
  gpu: type("GPU server", "gpu", "GPU server", "linux", "64 GB, RTX 4000", [27, 49, 58, 1], true),
  pi: type("Raspberry Pi", "pi", "Home server", "linux", "8 GB", [12, 41, 29, 0]),
};

export const MACHINE_KINDS = Object.keys(MACHINE_TYPES) as MachineKind[];
export const MAX_MACHINES = 8;
export const MAX_ACCOUNTS = 3;

export interface Machine {
  kind: MachineKind;
  name: string;
}

export interface FleetSpec {
  machines: Machine[];
  claude: number;
  codex: number;
}

export const DEFAULT_FLEET: FleetSpec = {
  machines: [
    { kind: "macbook", name: "macbook-01" },
    { kind: "studio", name: "studio-01" },
    { kind: "server", name: "server-01" },
    { kind: "gpu", name: "gpu-01" },
  ],
  claude: 2,
  codex: 1,
};

/** Same rule as Slug() in the Go collector, so a name typed here is a valid peer id there. */
export function slug(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-/, "")
    .slice(0, 32)
    .replace(/-$/, "");
}

export function uniqueName(wanted: string, taken: readonly string[]): string {
  const base = slug(wanted) || "machine";
  if (!taken.includes(base)) return base;
  const numbered = base.match(/^(.*)-(\d{2})$/);
  const stem = (numbered ? numbered[1] : base).slice(0, 28);
  for (let n = 2; ; n++) {
    const candidate = `${stem}-${String(n).padStart(2, "0")}`;
    if (!taken.includes(candidate)) return candidate;
  }
}

export function addMachine(spec: FleetSpec, kind: MachineKind): FleetSpec {
  if (spec.machines.length >= MAX_MACHINES) return spec;
  const name = uniqueName(
    `${MACHINE_TYPES[kind].baseName}-01`,
    spec.machines.map((m) => m.name),
  );
  return { ...spec, machines: [...spec.machines, { kind, name }] };
}

export const clampAccounts = (value: unknown) =>
  Math.min(MAX_ACCOUNTS, Math.max(0, Math.floor(Number(value) || 0)));

/** `fleet=macbook:macbook-01,gpu:gpu-01&ai=2.1`, kept in the URL hash so no server ever sees it. */
export function encodeFleet(spec: FleetSpec): string {
  const machines = spec.machines.map((m) => `${m.kind}:${m.name}`).join(",");
  return `fleet=${machines}&ai=${spec.claude}.${spec.codex}`;
}

/** Anything can be in a link, so every part is checked and an unusable one gives null. */
export function decodeFleet(hash: string): FleetSpec | null {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  const raw = params.get("fleet");
  if (raw === null) return null;
  const machines = parseMachines(
    raw.split(",").map((part) => {
      const [kind, name] = part.split(":");
      return { kind, name };
    }),
  );
  if (machines.length === 0) return null;
  const [claude, codex] = (params.get("ai") ?? "1.0").split(".");
  return { machines, claude: clampAccounts(claude), codex: clampAccounts(codex) };
}

/** Outside input to machines: unknown kinds are dropped, names made safe and unique. */
export function parseMachines(input: unknown): Machine[] {
  const machines: Machine[] = [];
  for (const entry of Array.isArray(input) ? input.slice(0, MAX_MACHINES) : []) {
    const { kind, name } = (entry ?? {}) as { kind?: unknown; name?: unknown };
    if (typeof kind !== "string" || !Object.hasOwn(MACHINE_TYPES, kind)) continue;
    const known = kind as MachineKind;
    machines.push({
      kind: known,
      name: uniqueName(
        (typeof name === "string" && slug(name)) || `${MACHINE_TYPES[known].baseName}-01`,
        machines.map((m) => m.name),
      ),
    });
  }
  return machines;
}

export const isMac = (machine: Machine) => MACHINE_TYPES[machine.kind].os === "macos";

/** The machine the apps talk to: the first Mac, because that one has the menu bar. */
export function hubOf(spec: FleetSpec): Machine {
  return spec.machines.find(isMac) ?? spec.machines[0];
}

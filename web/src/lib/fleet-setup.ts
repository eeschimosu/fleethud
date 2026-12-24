import { type FleetSpec, hubOf, isMac, type Machine, MACHINE_TYPES } from "./fleet-spec.ts";

export type InstallMethod = "brew" | "nix" | "ssh";
export type ConnectMethod = "tunnel" | "tailscale";

export interface SetupStep {
  title: string;
  /** The machines the step runs on, or the file or app it belongs to. */
  where: string;
  code: string;
}

export interface SetupOptions {
  method: InstallMethod;
  connect: ConnectMethod;
  tailnet?: string;
}

const REPO = "https://github.com/eeschimosu/fleethud";
const FORMULA = "eeschimosu/fleethud/fleethud-agent";
const FIRST_TUNNEL_PORT = 9421;
export const TAILNET_PLACEHOLDER = "your-tailnet.ts.net";

export const isTailnetName = (value: string) => /^[a-z0-9-]+\.ts\.net$/.test(value);

const names = (list: Machine[]) => list.map((m) => m.name).join(", ");

function tailnetOf(options: SetupOptions): string {
  const wanted = (options.tailnet ?? "").trim().toLowerCase();
  return isTailnetName(wanted) ? wanted : TAILNET_PLACEHOLDER;
}

/** The exact file `fleethud-agent --fleet-file` reads. */
export function fleetFile(spec: FleetSpec, options: SetupOptions) {
  const hub = hubOf(spec);
  return {
    name: "My fleet",
    id: hub.name,
    role: MACHINE_TYPES[hub.kind].role,
    peers: spec.machines
      .filter((m) => m !== hub)
      .map((m, i) => ({
        id: m.name,
        role: MACHINE_TYPES[m.kind].role,
        url:
          options.connect === "tunnel"
            ? `http://127.0.0.1:${FIRST_TUNNEL_PORT + i}`
            : `https://${m.name}.${tailnetOf(options)}`,
      })),
    ...(spec.codex > 0 ? { codexHomes: ["~/.codex"] } : {}),
  };
}

/** JSON to Nix, for the plain strings, lists and objects a fleet file contains. */
function toNix(value: unknown, indent: string): string {
  if (typeof value === "string") return JSON.stringify(value);
  const inner = `${indent}  `;
  if (Array.isArray(value)) {
    if (value.length === 0) return "[ ]";
    return `[\n${value.map((v) => inner + toNix(v, inner)).join("\n")}\n${indent}]`;
  }
  const lines = Object.entries(value as object).map(
    ([key, v]) => `${inner}${key} = ${toNix(v, inner)};`,
  );
  return `{\n${lines.join("\n")}\n${indent}}`;
}

function connectStep(others: Machine[], hub: Machine, connect: ConnectMethod): SetupStep[] {
  if (others.length === 0) return [];
  if (connect === "tailscale") {
    return [
      {
        title: "Share each collector on your tailnet",
        where: names(others),
        code: "tailscale serve --bg 9420",
      },
    ];
  }
  const options = "-o ExitOnForwardFailure=yes -o ServerAliveInterval=30";
  return [
    {
      title: "Open a tunnel to each machine",
      where: hub.name,
      code: others
        .map((m, i) => `ssh -fN ${options} -L ${FIRST_TUNNEL_PORT + i}:127.0.0.1:9420 ${m.name}`)
        .join("\n"),
    },
  ];
}

function brewSteps(spec: FleetSpec, connect: SetupStep[], json: string): SetupStep[] {
  return [
    {
      title: "Install the collector",
      where: names(spec.machines),
      code: `brew tap eeschimosu/fleethud ${REPO}\nbrew install ${FORMULA}\nbrew services start ${FORMULA}`,
    },
    ...connect,
    {
      title: "Tell the hub about your fleet",
      where: hubOf(spec).name,
      code: `cat > "$(brew --prefix)/etc/fleethud/fleet.json" <<'JSON'\n${json}\nJSON\nbrew services restart ${FORMULA}`,
    },
  ];
}

function sshSteps(others: Machine[], hub: Machine, connect: SetupStep[], json: string) {
  const install = [`git clone --depth 1 ${REPO}`];
  if (others.length > 0) {
    install.push(`fleethud/scripts/ssh-install.sh ${others.map((m) => m.name).join(" ")}`);
  }
  install.push(
    "mkdir -p ~/.local/bin ~/.fleethud",
    "(cd fleethud/agent && CGO_ENABLED=0 go build -o ~/.local/bin/fleethud-agent ./cmd/fleethud-agent)",
  );
  return [
    {
      title: "Build once, copy everywhere",
      where: `${hub.name}, with Go 1.24 or later`,
      code: install.join("\n"),
    },
    ...connect,
    {
      title: "Start the hub",
      where: hub.name,
      code: `cat > ~/.fleethud/fleet.json <<'JSON'\n${json}\nJSON\n~/.local/bin/fleethud-agent --fleet-file ~/.fleethud/fleet.json`,
    },
  ];
}

function nixSteps(spec: FleetSpec, others: Machine[], connect: SetupStep[], file: object) {
  const hub = hubOf(spec);
  const macs = spec.machines.filter(isMac);
  const linux = spec.machines.filter((m) => !isMac(m));
  const modules = [
    ...(macs.length > 0 ? [`# nix-darwin: ${names(macs)}\nfleethud.darwinModules.default`] : []),
    ...(linux.length > 0 ? [`# NixOS: ${names(linux)}\nfleethud.nixosModules.default`] : []),
  ];
  const readsHome = !isMac(hub) && spec.claude + spec.codex > 0;
  return [
    {
      title: "Add the flake",
      where: "flake.nix",
      code: `# inputs\nfleethud.url = "github:eeschimosu/fleethud";\n\n# modules\n${modules.join("\n")}`,
    },
    ...(others.length > 0
      ? [
          {
            title: "Turn the collector on",
            where: names(others),
            code: "services.fleethud-agent.enable = true;",
          },
        ]
      : []),
    ...connect,
    {
      title: "Make this one the hub",
      where: hub.name,
      code: `services.fleethud-agent = {\n  enable = true;\n${
        readsHome ? '  user = "you"; # the account whose quotas it may read\n' : ""
      }  fleet = ${toNix(file, "  ")};\n};`,
    },
  ];
}

function appStep(hub: Machine, options: SetupOptions): SetupStep {
  const local = "http://127.0.0.1:9420/v1/fleet";
  const remote = `https://${hub.name}.${tailnetOf(options)}/v1/fleet`;
  const lines = isMac(hub) ? [local] : [];
  if (options.connect === "tailscale") {
    lines.push(`# After "tailscale serve --bg 9420" on ${hub.name}, also from your iPhone`, remote);
  } else if (!isMac(hub)) {
    lines.push(`# After "ssh -fN -L 9420:127.0.0.1:9420 ${hub.name}" on your Mac`, local);
  }
  return { title: "Connect the app", where: "FleetHUD, Source tab", code: lines.join("\n") };
}

export function buildSetup(spec: FleetSpec, options: SetupOptions): SetupStep[] {
  const hub = hubOf(spec);
  const others = spec.machines.filter((m) => m !== hub);
  const file = fleetFile(spec, options);
  const json = JSON.stringify(file, null, 2);
  const connect = connectStep(others, hub, options.connect);

  const steps =
    options.method === "brew"
      ? brewSteps(spec, connect, json)
      : options.method === "ssh"
        ? sshSteps(others, hub, connect, json)
        : nixSteps(spec, others, connect, file);

  if (spec.claude > 0) {
    const agent = options.method === "ssh" ? "~/.local/bin/fleethud-agent" : "fleethud-agent";
    const command = `${agent} claude-statusline --account Claude`;
    steps.push({
      title: "Feed it your Claude quota",
      where: "~/.claude/settings.json",
      code: JSON.stringify({ statusLine: { type: "command", command } }, null, 2),
    });
  }
  return [...steps, appStep(hub, options)];
}

export function setupAsText(steps: SetupStep[]): string {
  return `${steps.map((s, i) => `# ${i + 1}. ${s.title} (${s.where})\n${s.code}`).join("\n\n")}\n`;
}

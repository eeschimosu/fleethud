export type ScenarioKey = "healthy" | "quota" | "offline";

export interface DemoHost {
  id: string;
  name: string;
  role: string;
  os: string;
  status: "online" | "degraded" | "offline";
  uptime: string;
  cpu: number;
  ram: number;
  swap: number;
  disk: number;
  failedUnits: string[];
  backupLabel: string;
  backupState: "fresh" | "stale" | "failed";
  lanes: number;
  history: number[];
  errorMessage?: string;
}

export interface DemoQuota {
  id: string;
  label: string;
  window: string;
  used: number;
  resetsIn: string;
  activeLanes: number;
}

export interface DemoLane {
  id: string;
  title: string;
  host: string;
  agent: string;
  repo: string;
  pr: number;
  checkState: "passing" | "running" | "failing";
  deepLink: string;
}

export interface FleetScenarioData {
  key: ScenarioKey;
  label: string;
  headlineStatus: string;
  alertBanner?: {
    severity: "warning" | "critical";
    title: string;
    detail: string;
  };
  hosts: DemoHost[];
  quotas: DemoQuota[];
  lanes: DemoLane[];
}

export const FLEET_SCENARIOS: Record<ScenarioKey, FleetScenarioData> = {
  healthy: {
    key: "healthy",
    label: "All green",
    headlineStatus: "4/4 hosts online",
    hosts: [
      {
        id: "macbook-m4",
        name: "macbook-m4",
        role: "Primary Mac",
        os: "macOS 26.4",
        status: "online",
        uptime: "4d 18h",
        cpu: 34,
        ram: 62,
        swap: 5,
        disk: 51,
        failedUnits: [],
        backupLabel: "restic-s3 · 40m ago",
        backupState: "fresh",
        lanes: 2,
        history: [24, 28, 36, 31, 40, 35, 34],
      },
      {
        id: "worker-01",
        name: "worker-01",
        role: "Agent Runner",
        os: "Ubuntu 24.04",
        status: "online",
        uptime: "22d 1h",
        cpu: 68,
        ram: 67,
        swap: 7,
        disk: 34,
        failedUnits: [],
        backupLabel: "borg-nas · 1h ago",
        backupState: "fresh",
        lanes: 3,
        history: [52, 60, 65, 71, 66, 70, 68],
      },
      {
        id: "ci-node",
        name: "ci-node",
        role: "CI Runner",
        os: "macOS 26.4",
        status: "online",
        uptime: "11d 8h",
        cpu: 49,
        ram: 54,
        swap: 3,
        disk: 58,
        failedUnits: [],
        backupLabel: "tm-nas · 2h ago",
        backupState: "fresh",
        lanes: 1,
        history: [18, 35, 62, 58, 44, 51, 49],
      },
      {
        id: "linux-desk",
        name: "linux-desk",
        role: "Workstation",
        os: "Arch Linux",
        status: "online",
        uptime: "7d 3h",
        cpu: 19,
        ram: 41,
        swap: 0,
        disk: 21,
        failedUnits: [],
        backupLabel: "restic-s3 · 1h ago",
        backupState: "fresh",
        lanes: 0,
        history: [14, 17, 22, 19, 16, 20, 19],
      },
    ],
    quotas: [
      {
        id: "claude-a",
        label: "Claude Max A",
        window: "5h rolling",
        used: 64,
        resetsIn: "1h 42m",
        activeLanes: 3,
      },
      {
        id: "claude-b",
        label: "Claude Max B",
        window: "5h rolling",
        used: 28,
        resetsIn: "3h 40m",
        activeLanes: 1,
      },
      {
        id: "codex",
        label: "Codex Pro",
        window: "24h pool",
        used: 46,
        resetsIn: "8h 10m",
        activeLanes: 1,
      },
      {
        id: "gemini",
        label: "Gemini Ultra",
        window: "24h pool",
        used: 39,
        resetsIn: "9h 40m",
        activeLanes: 1,
      },
    ],
    lanes: [
      {
        id: "l1",
        title: "Swift 6 widget timeline refresh",
        host: "macbook-m4",
        agent: "Gemini 2.5 Pro",
        repo: "fleethud",
        pr: 142,
        checkState: "passing",
        deepLink: "t3code://thread/thr_01fh_widget?host=macbook-m4",
      },
      {
        id: "l2",
        title: "Go read-only host collector tests",
        host: "worker-01",
        agent: "Claude Opus",
        repo: "fleethud",
        pr: 143,
        checkState: "running",
        deepLink: "t3code://thread/thr_02fh_agent?host=worker-01",
      },
      {
        id: "l3",
        title: "Cloudflare Workers cache headers",
        host: "worker-01",
        agent: "Codex",
        repo: "edge-site",
        pr: 57,
        checkState: "passing",
        deepLink: "t3code://thread/thr_04es_cache?host=worker-01",
      },
    ],
  },
  quota: {
    key: "quota",
    label: "Quota burn",
    headlineStatus: "3/3 hosts · high burn",
    alertBanner: {
      severity: "critical",
      title: "Claude Max A at 91% with 4 active lanes",
      detail:
        "Window resets in 1h 23m. Move overflow lanes to Claude Max B (79%) or Gemini Ultra (34%).",
    },
    hosts: [
      {
        id: "worker-01",
        name: "worker-01",
        role: "Agent Runner",
        os: "Ubuntu 24.04",
        status: "degraded",
        uptime: "22d 1h",
        cpu: 91,
        ram: 86,
        swap: 46,
        disk: 84,
        failedUnits: [],
        backupLabel: "borg-nas · 1h ago",
        backupState: "fresh",
        lanes: 4,
        history: [74, 80, 86, 92, 94, 89, 91],
      },
      {
        id: "macbook-m4",
        name: "macbook-m4",
        role: "Primary Mac",
        os: "macOS 26.4",
        status: "online",
        uptime: "4d 18h",
        cpu: 79,
        ram: 82,
        swap: 39,
        disk: 54,
        failedUnits: [],
        backupLabel: "restic-s3 · 30m ago",
        backupState: "fresh",
        lanes: 2,
        history: [58, 66, 72, 81, 77, 83, 79],
      },
      {
        id: "ci-node",
        name: "ci-node",
        role: "CI Runner",
        os: "macOS 26.4",
        status: "online",
        uptime: "11d 8h",
        cpu: 64,
        ram: 68,
        swap: 11,
        disk: 62,
        failedUnits: [],
        backupLabel: "tm-nas · 2h ago",
        backupState: "fresh",
        lanes: 0,
        history: [41, 55, 68, 61, 67, 63, 64],
      },
    ],
    quotas: [
      {
        id: "claude-a",
        label: "Claude Max A",
        window: "5h rolling",
        used: 91,
        resetsIn: "1h 23m",
        activeLanes: 4,
      },
      {
        id: "claude-b",
        label: "Claude Max B",
        window: "5h rolling",
        used: 79,
        resetsIn: "2h 10m",
        activeLanes: 2,
      },
      {
        id: "codex",
        label: "Codex Pro",
        window: "24h pool",
        used: 52,
        resetsIn: "7h 20m",
        activeLanes: 1,
      },
      {
        id: "gemini",
        label: "Gemini Ultra",
        window: "24h pool",
        used: 34,
        resetsIn: "8h 55m",
        activeLanes: 1,
      },
    ],
    lanes: [
      {
        id: "q1",
        title: "Parallel PR rebase wave (6 files)",
        host: "worker-01",
        agent: "Claude Opus",
        repo: "core-api",
        pr: 901,
        checkState: "running",
        deepLink: "t3code://thread/thr_q1_auth?host=worker-01",
      },
      {
        id: "q2",
        title: "Rate-limit backoff retry queue",
        host: "worker-01",
        agent: "Claude Opus",
        repo: "worker-queue",
        pr: 204,
        checkState: "failing",
        deepLink: "t3code://thread/thr_q3_retry?host=worker-01",
      },
      {
        id: "q3",
        title: "Menu bar sparkline GPU pass",
        host: "macbook-m4",
        agent: "Gemini 2.5 Pro",
        repo: "fleethud",
        pr: 148,
        checkState: "passing",
        deepLink: "t3code://thread/thr_q2_spark?host=macbook-m4",
      },
    ],
  },
  offline: {
    key: "offline",
    label: "Host offline",
    headlineStatus: "2/3 hosts · 1 offline",
    alertBanner: {
      severity: "critical",
      title: "ci-node unreachable and 2 failed systemd units on worker-01",
      detail: "TCP timeout after 4.0s over Tailscale. restic-backup.service exited with code 1.",
    },
    hosts: [
      {
        id: "ci-node",
        name: "ci-node",
        role: "CI Runner",
        os: "macOS 26.4",
        status: "offline",
        uptime: "Offline",
        cpu: 0,
        ram: 0,
        swap: 0,
        disk: 58,
        failedUnits: [],
        backupLabel: "tm-nas · 3d ago",
        backupState: "failed",
        lanes: 0,
        history: [48, 52, 49, 0, 0, 0, 0],
        errorMessage: "Tailscale peer unreachable. TCP timeout after 4.0s on :9420.",
      },
      {
        id: "worker-01",
        name: "worker-01",
        role: "Agent Runner",
        os: "Ubuntu 24.04",
        status: "degraded",
        uptime: "22d 1h",
        cpu: 74,
        ram: 93,
        swap: 70,
        disk: 94,
        failedUnits: ["restic-backup.service", "docker-prune.timer"],
        backupLabel: "borg-nas · 2d ago",
        backupState: "stale",
        lanes: 2,
        history: [60, 65, 78, 82, 71, 76, 74],
      },
      {
        id: "macbook-m4",
        name: "macbook-m4",
        role: "Primary Mac",
        os: "macOS 26.4",
        status: "online",
        uptime: "4d 18h",
        cpu: 27,
        ram: 51,
        swap: 3,
        disk: 51,
        failedUnits: [],
        backupLabel: "restic-s3 · 25m ago",
        backupState: "fresh",
        lanes: 1,
        history: [29, 25, 31, 28, 26, 27, 27],
      },
    ],
    quotas: [
      {
        id: "claude-a",
        label: "Claude Max A",
        window: "5h rolling",
        used: 83,
        resetsIn: "55m",
        activeLanes: 2,
      },
      {
        id: "codex",
        label: "Codex Pro",
        window: "24h pool",
        used: 31,
        resetsIn: "6h 0m",
        activeLanes: 1,
      },
    ],
    lanes: [
      {
        id: "d1",
        title: "Investigate OOM on integration suite",
        host: "worker-01",
        agent: "Claude Opus",
        repo: "core-api",
        pr: 912,
        checkState: "failing",
        deepLink: "t3code://thread/thr_d1_oom?host=worker-01",
      },
      {
        id: "d2",
        title: "Verify offline host reconnect banner",
        host: "macbook-m4",
        agent: "Gemini 2.5 Pro",
        repo: "fleethud",
        pr: 151,
        checkState: "passing",
        deepLink: "t3code://thread/thr_d2_offline?host=macbook-m4",
      },
    ],
  },
};

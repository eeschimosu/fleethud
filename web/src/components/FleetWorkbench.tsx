import { useEffect, useRef, useState } from "react";
import { FLEET_SCENARIOS, type DemoHost, type ScenarioKey } from "../data/fleetFixtures";
import { onFrame } from "../lib/scroll-engine";
import Meter, { MenuBarGlyph, meterFill, meterText } from "./Meter";

interface WebModelContextTool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  execute: (args?: Record<string, unknown>) => Promise<unknown> | unknown;
}

interface WebModelContext {
  registerTool: (tool: WebModelContextTool) => (() => void) | void;
  unregisterTool?: (name: string) => void;
}

declare global {
  interface Navigator {
    modelContext?: WebModelContext;
  }
}

function statusDotColor(status: DemoHost["status"]): string {
  if (status === "offline") return "var(--crit-fill)";
  if (status === "degraded") return "var(--warn-fill)";
  return "var(--ok-fill)";
}

function formatHMS(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
}

function Sparkline({ points, color }: { points: number[]; color: string }) {
  const width = 88;
  const height = 26;
  const step = points.length > 1 ? width / (points.length - 1) : width;
  const coords = points.map((v, i) => {
    const x = i * step;
    const y = height - (Math.min(100, Math.max(0, v)) / 100) * (height - 4) - 2;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      aria-hidden="true"
      className="shrink-0"
    >
      <polyline
        fill="none"
        stroke={color}
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={coords.join(" ")}
      />
    </svg>
  );
}

const INITIAL_RESET_SECONDS: Record<ScenarioKey, number> = {
  healthy: 1 * 3600 + 42 * 60 + 18,
  quota: 1 * 3600 + 23 * 60 + 5,
  offline: 55 * 60 + 14,
};

export default function FleetWorkbench() {
  const [scenarioKey, setScenarioKey] = useState<ScenarioKey>("healthy");
  const [selectedHostId, setSelectedHostId] = useState<string>("macbook-m4");
  const [lastDeepLink, setLastDeepLink] = useState<string | null>(null);
  const [isStreaming, setIsStreaming] = useState(true);
  const [tick, setTick] = useState(0);

  const scenarioRef = useRef<ScenarioKey>(scenarioKey);
  scenarioRef.current = scenarioKey;
  const streamingRef = useRef(isStreaming);
  streamingRef.current = isStreaming;
  const countdownRef = useRef<HTMLSpanElement>(null);
  const baseSecondsRef = useRef(INITIAL_RESET_SECONDS.healthy);
  const startTimeRef = useRef<number>(0);

  // Drive live 1Hz quota reset countdown on the single shared rAF loop (zero React re-renders!)
  useEffect(() => {
    baseSecondsRef.current = INITIAL_RESET_SECONDS[scenarioKey];
    startTimeRef.current = performance.now();
    const initial = formatHMS(baseSecondsRef.current);
    if (countdownRef.current) countdownRef.current.textContent = initial;
  }, [scenarioKey]);

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) return;

    startTimeRef.current = performance.now();
    let lastDisplayed = -1;

    return onFrame((now) => {
      if (!streamingRef.current) return;
      const elapsed = Math.floor((now - startTimeRef.current) / 1000);
      const remaining = Math.max(0, baseSecondsRef.current - elapsed);
      if (remaining !== lastDisplayed) {
        lastDisplayed = remaining;
        const formatted = formatHMS(remaining);
        if (countdownRef.current) countdownRef.current.textContent = formatted;
      }
    });
  }, []);

  // WebMCP: feature-detected navigator.modelContext.registerTool
  useEffect(() => {
    const mc = typeof navigator !== "undefined" ? navigator.modelContext : undefined;
    if (!mc || typeof mc.registerTool !== "function") return;

    const cleanups: Array<() => void> = [];
    const register = (tool: WebModelContextTool) => {
      const dispose = mc.registerTool(tool);
      if (typeof dispose === "function") {
        cleanups.push(dispose);
      } else if (typeof mc.unregisterTool === "function") {
        cleanups.push(() => mc.unregisterTool?.(tool.name));
      }
    };

    register({
      name: "inspect_demo_cluster",
      description:
        "Inspect FleetHUD interactive multi-machine telemetry cluster (healthy, quota, or offline) and focus a specific host in the live HUD.",
      inputSchema: {
        type: "object",
        properties: {
          scenario: { type: "string", enum: ["healthy", "quota", "offline"] },
          hostId: { type: "string" },
        },
      },
      execute: (args = {}) => {
        const raw = String(args.scenario || scenarioRef.current);
        const key: ScenarioKey = raw === "quota" || raw === "offline" ? raw : "healthy";
        const data = FLEET_SCENARIOS[key];
        setScenarioKey(key);
        const hostId = typeof args.hostId === "string" ? args.hostId.trim() : "";
        const matched = data.hosts.find((h) => h.id === hostId);
        setSelectedHostId(matched ? matched.id : data.hosts[0].id);
        return {
          scenario: key,
          headlineStatus: data.headlineStatus,
          hosts: matched ? [matched] : data.hosts,
          quotas: data.quotas,
          lanes: data.lanes,
        };
      },
    });

    register({
      name: "simulate_host_alert",
      description:
        "Switch the live FleetHUD cockpit to a fault scenario (quota burn or offline host) and return active alerts.",
      inputSchema: {
        type: "object",
        properties: {
          scenario: { type: "string", enum: ["quota", "offline", "healthy"] },
          hostId: { type: "string" },
        },
      },
      execute: (args = {}) => {
        const raw = String(args.scenario || "offline");
        const key: ScenarioKey = raw === "quota" || raw === "healthy" ? raw : "offline";
        const data = FLEET_SCENARIOS[key];
        setScenarioKey(key);
        const hostId = typeof args.hostId === "string" ? args.hostId.trim() : "";
        const target = data.hosts.find((h) => h.id === hostId) ?? data.hosts[0];
        setSelectedHostId(target.id);
        return {
          scenario: key,
          focusedHost: target.name,
          status: target.status,
          alertBanner: data.alertBanner ?? null,
          failedUnits: target.failedUnits,
        };
      },
    });

    return () => {
      for (const fn of cleanups) {
        try {
          fn();
        } catch {
          // ignore cleanup errors from experimental WebMCP polyfills
        }
      }
    };
  }, []);

  // Host vitals drift a few points so the instrument reads as live, never as a screenshot
  useEffect(() => {
    if (!isStreaming || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => setTick((t) => t + 1), 1800);
    return () => window.clearInterval(timer);
  }, [isStreaming]);

  const scenario = FLEET_SCENARIOS[scenarioKey];
  const selected = scenario.hosts.find((h) => h.id === selectedHostId) ?? scenario.hosts[0];
  const drift = (seed: number, base: number) =>
    tick === 0 || selected.status === "offline"
      ? base
      : Math.min(99, Math.max(2, base + Math.round(Math.sin((tick + seed) * 1.15) * 3)));
  const cpu = drift(1, selected.cpu);
  const vitals = [
    { label: "CPU", value: cpu },
    { label: "RAM", value: drift(4, selected.ram) },
    { label: "Swap", value: selected.swap },
    { label: "Disk", value: selected.disk },
  ];
  const history = tick === 0 ? selected.history : [...selected.history.slice(1), cpu];
  const online = scenario.hosts.filter((h) => h.status !== "offline").length;
  const peakQuota = scenario.quotas.reduce((max, q) => (q.used > max.used ? q : max));

  function handleScenarioChange(next: ScenarioKey) {
    setScenarioKey(next);
    setSelectedHostId(FLEET_SCENARIOS[next].hosts[0].id);
    setLastDeepLink(null);
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Fleet scenario"
          className="segmented max-sm:w-full"
          style={{ boxShadow: "inset 0 0 0 1px var(--hairline)" }}
        >
          {(["healthy", "quota", "offline"] as const).map((key) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={scenarioKey === key}
              onClick={() => handleScenarioChange(key)}
            >
              {FLEET_SCENARIOS[key].label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-4 max-sm:w-full max-sm:justify-between">
          <p className="sm text-[var(--ink-3)]">Demo fleet. Click anything.</p>
          <button
            type="button"
            onClick={() => setIsStreaming((v) => !v)}
            className="nav-link cursor-pointer underline decoration-[var(--hairline-strong)] underline-offset-4"
          >
            {isStreaming ? "Pause telemetry" : "Resume telemetry"}
          </button>
        </div>
      </div>

      <div className="desk">
        <div className="menubar" aria-hidden="true">
          <div className="flex items-center gap-4">
            <span className="font-bold">Finder</span>
            <span className="hidden font-medium sm:inline">File</span>
            <span className="hidden font-medium sm:inline">Edit</span>
            <span className="hidden font-medium sm:inline">View</span>
          </div>
          <div className="flex items-center gap-3">
            <span
              className="menubar-item"
              style={online < scenario.hosts.length ? { color: "var(--crit)" } : undefined}
            >
              <MenuBarGlyph />
              {online}/{scenario.hosts.length}
            </span>
            <span>Tue 09:41</span>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 p-3 sm:p-5 lg:grid-cols-12 lg:gap-8 lg:px-10 lg:pb-0 lg:pt-3">
          {/* macOS popover, hanging from its menu bar item */}
          <div className="face p-4 sm:p-5 lg:order-2 lg:col-span-7 lg:mb-10">
            <div className="flex items-center justify-between gap-3">
              <span className="flex items-center gap-2.5 text-[1.0625rem] font-extrabold tracking-[-0.02em] text-[var(--ink-1)]">
                <span
                  className="dot"
                  style={{
                    backgroundColor: scenario.alertBanner ? "var(--crit-fill)" : "var(--ok-fill)",
                  }}
                />
                FleetHUD
              </span>
              <span className="sm font-semibold text-[var(--ink-3)]">
                {scenario.headlineStatus}
              </span>
            </div>

            {scenario.alertBanner && (
              <div className="notice notice-crit mt-3.5">
                <p className="font-bold">{scenario.alertBanner.title}</p>
                <p className="text-[var(--ink-2)]">{scenario.alertBanner.detail}</p>
              </div>
            )}

            <div
              role="tablist"
              aria-label="Monitored machines"
              className="segmented mt-3.5 !grid w-full grid-cols-2 sm:auto-cols-fr sm:grid-flow-col sm:grid-cols-none"
            >
              {scenario.hosts.map((host) => (
                <button
                  key={host.id}
                  type="button"
                  role="tab"
                  aria-selected={selected.id === host.id}
                  onClick={() => setSelectedHostId(host.id)}
                  className="flex items-center justify-center gap-2"
                >
                  <span className="dot" style={{ backgroundColor: statusDotColor(host.status) }} />
                  {host.name}
                </button>
              ))}
            </div>

            <div className="mt-5 flex items-start justify-between gap-3">
              <div>
                <p className="strong">
                  {selected.name}{" "}
                  <span className="font-medium text-[var(--ink-3)]">{selected.role}</span>
                </p>
                <p className="sm text-[var(--ink-3)]">
                  {selected.os} ·{" "}
                  {selected.status === "offline"
                    ? "Collector unreachable"
                    : `Up ${selected.uptime}`}
                </p>
              </div>
              {selected.status !== "offline" && (
                <Sparkline points={history} color={meterFill(cpu)} />
              )}
            </div>

            {selected.status === "offline" ? (
              <p className="notice notice-crit mt-4 font-semibold">{selected.errorMessage}</p>
            ) : (
              <div className="mt-4 grid grid-cols-2 gap-x-5 gap-y-4 sm:grid-cols-4">
                {vitals.map((metric) => (
                  <div key={metric.label}>
                    <div className="mb-1.5 flex items-baseline justify-between">
                      <span className="sm font-medium text-[var(--ink-3)]">{metric.label}</span>
                      <span
                        className="text-[1.0625rem] font-extrabold leading-none"
                        style={{ color: meterText(metric.value) }}
                      >
                        {metric.value}%
                      </span>
                    </div>
                    <Meter percent={metric.value} segments={9} />
                  </div>
                ))}
              </div>
            )}

            <div className="sm mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 font-semibold">
              <span
                style={{
                  color:
                    selected.status === "offline"
                      ? "var(--ink-3)"
                      : selected.failedUnits.length > 0
                        ? "var(--crit)"
                        : "var(--ok)",
                }}
              >
                {selected.status === "offline"
                  ? "Units unverified (offline)"
                  : selected.failedUnits.length === 0
                    ? "0 failed units"
                    : `${selected.failedUnits.length} failed: ${selected.failedUnits.join(", ")}`}
              </span>
              <span
                style={{
                  color:
                    selected.backupState === "fresh"
                      ? "var(--ink-3)"
                      : selected.backupState === "stale"
                        ? "var(--warn)"
                        : "var(--crit)",
                }}
              >
                Backup {selected.backupLabel}
              </span>
            </div>

            <div className="mt-5 border-t border-[var(--hairline)]">
              {scenario.lanes.map((lane) => (
                <div
                  key={lane.id}
                  className="flex items-center justify-between gap-4 border-b border-[var(--hairline)] py-3 last:border-b-0 last:pb-0"
                >
                  <div className="sm min-w-0">
                    <p className="strong">{lane.title}</p>
                    <p className="text-[var(--ink-3)]">
                      {lane.host} · {lane.agent} · PR #{lane.pr} ·{" "}
                      <span
                        className="font-semibold"
                        style={{
                          color:
                            lane.checkState === "passing"
                              ? "var(--ok)"
                              : lane.checkState === "failing"
                                ? "var(--crit)"
                                : "var(--warn)",
                        }}
                      >
                        {lane.checkState === "passing"
                          ? "checks green"
                          : lane.checkState === "failing"
                            ? "CI failed"
                            : "CI running"}
                      </span>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setLastDeepLink(lane.deepLink)}
                    className="btn btn-plain btn-sm shrink-0"
                  >
                    Open T3
                  </button>
                </div>
              ))}
            </div>
            {lastDeepLink && (
              <p className="code mt-3 break-all text-[var(--accent-text)]" role="status">
                Dispatched deep link: {lastDeepLink}
              </p>
            )}
          </div>

          {/* iPhone companion: a framed device on desktop, a plain card on mobile */}
          <div className="phone p-5 lg:order-1 lg:col-span-5 lg:mx-auto lg:mt-8 lg:w-full lg:max-w-[352px] lg:self-stretch lg:px-6 lg:pt-5">
            <div
              className="sm mb-6 hidden items-center justify-between font-bold lg:flex"
              aria-hidden="true"
            >
              <span>9:41</span>
              <span className="h-[26px] w-[92px] rounded-full bg-[var(--bezel)]" />
              <span>5G</span>
            </div>
            <p className="text-[1.75rem] font-extrabold leading-none tracking-[-0.035em]">Quotas</p>
            <p className="sm mt-2 text-[var(--ink-3)]">
              {peakQuota.label} resets in{" "}
              <span ref={countdownRef} className="strong">
                {formatHMS(INITIAL_RESET_SECONDS[scenarioKey])}
              </span>
            </p>
            <div className="mt-6 space-y-5">
              {scenario.quotas.map((quota) => (
                <div key={quota.id}>
                  <div className="mb-2 flex items-baseline justify-between gap-2">
                    <span className="sm strong">{quota.label}</span>
                    <span
                      className="text-[1.0625rem] font-extrabold leading-none"
                      style={{ color: meterText(quota.used) }}
                    >
                      {quota.used}%
                    </span>
                  </div>
                  <Meter percent={quota.used} segments={20} />
                  <p className="sm mt-1.5 text-[var(--ink-3)]">
                    {quota.window} · resets in {quota.resetsIn}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

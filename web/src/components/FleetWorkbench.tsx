import { useEffect, useRef, useState } from "react";
import { FLEET_SCENARIOS, type DemoHost, type ScenarioKey } from "../data/fleetFixtures";
import {
  demoClock,
  formatCountdown,
  formatRemaining,
  READING_EVERY_SECONDS,
  readingAt,
  rollingHistory,
  secondsLeft,
} from "../lib/demo-telemetry";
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

/** CPU over the last readings: a soft fill, the line, and a pen point on the newest value. */
function Sparkline({ points, color }: { points: number[]; color: string }) {
  const width = 96;
  const height = 32;
  const inset = 4;
  const step = (width - inset * 2) / Math.max(1, points.length - 1);
  const coords = points.map((v, i) => ({
    x: inset + i * step,
    y: height - inset - (Math.min(100, Math.max(0, v)) / 100) * (height - inset * 2),
  }));
  const line = coords.map(({ x, y }) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const last = coords[coords.length - 1];
  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      aria-hidden="true"
      className="shrink-0"
      data-sparkline
    >
      <polygon
        fill={color}
        fillOpacity="0.14"
        points={`${inset},${height} ${line} ${last.x.toFixed(1)},${height}`}
      />
      <polyline
        fill="none"
        stroke={color}
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={line}
      />
      <circle
        cx={last.x}
        cy={last.y}
        r="3"
        fill={color}
        stroke="var(--surface-2)"
        strokeWidth="1.5"
      />
    </svg>
  );
}

const SCENARIO_ORDER: readonly ScenarioKey[] = ["healthy", "quota", "offline"];

function handleRovingTabs<T extends string>(
  e: React.KeyboardEvent<HTMLButtonElement>,
  items: readonly T[],
  current: T,
  onSelect: (next: T) => void,
) {
  const idx = items.indexOf(current);
  if (idx === -1) return;
  let nextIdx: number | null = null;
  if (e.key === "ArrowRight") nextIdx = (idx + 1) % items.length;
  else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + items.length) % items.length;
  else if (e.key === "Home") nextIdx = 0;
  else if (e.key === "End") nextIdx = items.length - 1;
  if (nextIdx === null) return;

  e.preventDefault();
  const next = items[nextIdx];
  onSelect(next);
  const tablist = e.currentTarget.closest('[role="tablist"]');
  const buttons = tablist?.querySelectorAll<HTMLButtonElement>('[role="tab"]');
  buttons?.[nextIdx]?.focus();
}

export default function FleetWorkbench() {
  const [scenarioKey, setScenarioKey] = useState<ScenarioKey>("healthy");
  const [selectedHostId, setSelectedHostId] = useState<string>("macbook-m4");
  const [selectedLaneLink, setSelectedLaneLink] = useState<{ id: string; url: string } | null>(
    null,
  );
  const [isStreaming, setIsStreaming] = useState(true);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [elapsed, setElapsed] = useState(0);

  const scenarioRef = useRef<ScenarioKey>(scenarioKey);
  scenarioRef.current = scenarioKey;

  useEffect(() => {
    setReducedMotion(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }, []);

  // Each scenario tells its story from the start
  useEffect(() => setElapsed(0), [scenarioKey]);

  // One 1 Hz clock drives readings, countdowns and the menu bar. It rests in a hidden tab.
  const isRunning = isStreaming && !reducedMotion;
  useEffect(() => {
    if (!isRunning) return;
    const id = window.setInterval(() => {
      if (!document.hidden) setElapsed((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [isRunning]);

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

  const scenario = FLEET_SCENARIOS[scenarioKey];
  const selected = scenario.hosts.find((h) => h.id === selectedHostId) ?? scenario.hosts[0];
  const reading = Math.floor(elapsed / READING_EVERY_SECONDS);
  const seed = scenario.hosts.indexOf(selected) + 1;
  const cpu = readingAt(selected.cpu, seed, reading);
  const vitals = [
    { label: "CPU", value: cpu },
    { label: "RAM", value: readingAt(selected.ram, seed + 4, reading) },
    { label: "Swap", value: selected.swap },
    { label: "Disk", value: selected.disk },
  ];
  const history = rollingHistory(selected.history, selected.cpu, seed, reading);
  const clock = demoClock(elapsed);
  const online = scenario.hosts.filter((h) => h.status !== "offline").length;
  const peakQuota = scenario.quotas.reduce((max, q) => (q.used > max.used ? q : max));
  const menuBarAlert = online < scenario.hosts.length || Boolean(scenario.alertBanner);

  function handleScenarioChange(next: ScenarioKey) {
    setScenarioKey(next);
    setSelectedHostId(FLEET_SCENARIOS[next].hosts[0].id);
    setSelectedLaneLink(null);
  }

  return (
    <div>
      <p className="sr-only" aria-live="polite">
        Scenario: {scenario.label}. {scenario.headlineStatus}.
      </p>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Fleet scenario"
          className="segmented segmented-tight max-sm:w-full"
          style={{ boxShadow: "inset 0 0 0 1px var(--hairline)" }}
        >
          {SCENARIO_ORDER.map((key) => (
            <button
              key={key}
              id={`scenario-tab-${key}`}
              type="button"
              role="tab"
              aria-selected={scenarioKey === key}
              aria-controls="workbench-scenario-panel"
              tabIndex={scenarioKey === key ? 0 : -1}
              onClick={() => handleScenarioChange(key)}
              onKeyDown={(e) =>
                handleRovingTabs(e, SCENARIO_ORDER, scenarioKey, handleScenarioChange)
              }
            >
              {FLEET_SCENARIOS[key].label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-4 max-sm:w-full max-sm:justify-between">
          <p className="sm text-[var(--ink-3)]">Demo fleet. Click anything.</p>
          {!reducedMotion && (
            <button
              type="button"
              onClick={() => setIsStreaming((v) => !v)}
              className="nav-link cursor-pointer underline decoration-[var(--hairline-strong)] underline-offset-4"
            >
              {isStreaming ? "Pause telemetry" : "Resume telemetry"}
            </button>
          )}
        </div>
      </div>

      <div
        id="workbench-scenario-panel"
        role="tabpanel"
        aria-labelledby={`scenario-tab-${scenarioKey}`}
        className="desk"
      >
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
              style={menuBarAlert ? { color: "var(--crit)" } : undefined}
            >
              <MenuBarGlyph />
              {online}/{scenario.hosts.length}
              {peakQuota.used >= 88 ? ` · ${peakQuota.used}%` : ""}
            </span>
            <span>
              Tue {String(clock.hour).padStart(2, "0")}:{clock.minute}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 p-3 sm:p-5 lg:grid-cols-12 lg:gap-8 lg:px-10 lg:pb-0 lg:pt-3">
          {/* macOS popover, hanging from its menu bar item */}
          <div className="face p-4 sm:p-5 lg:order-2 lg:col-span-7 lg:mb-10">
            <div className="flex items-center justify-between gap-3">
              <span className="flex items-center gap-2.5 text-[1.0625rem] font-extrabold tracking-[-0.02em] text-[var(--ink-1)]">
                <span
                  key={isRunning ? reading : "still"}
                  className={isRunning && reading > 0 ? "dot dot-beat" : "dot"}
                  style={{
                    backgroundColor: scenario.alertBanner ? "var(--crit-fill)" : "var(--ok-fill)",
                  }}
                />
                FleetHUD
              </span>
              <span className="sm font-semibold text-[var(--ink-3)]">
                {isStreaming ? "" : "Paused · "}
                {scenario.headlineStatus}
              </span>
            </div>

            {scenario.alertBanner && (
              <div className="notice notice-crit mt-3.5">
                <p className="font-bold">{scenario.alertBanner.title}</p>
                <p className="text-[var(--ink-2)]">
                  {scenario.alertBanner.detail.replace(
                    `resets in ${peakQuota.resetsIn}`,
                    `resets in ${formatRemaining(secondsLeft(peakQuota.resetsIn, elapsed))}`,
                  )}
                </p>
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
                  id={`host-tab-${host.id}`}
                  type="button"
                  role="tab"
                  aria-selected={selected.id === host.id}
                  aria-controls="workbench-host-panel"
                  tabIndex={selected.id === host.id ? 0 : -1}
                  onClick={() => setSelectedHostId(host.id)}
                  onKeyDown={(e) =>
                    handleRovingTabs(
                      e,
                      scenario.hosts.map((h) => h.id),
                      selected.id,
                      setSelectedHostId,
                    )
                  }
                  className="flex items-center justify-center gap-2"
                >
                  <span className="dot" style={{ backgroundColor: statusDotColor(host.status) }} />
                  {host.name}
                </button>
              ))}
            </div>

            <div
              id="workbench-host-panel"
              role="tabpanel"
              aria-labelledby={`host-tab-${selected.id}`}
            >
              <div className="mt-5 flex items-start justify-between gap-3">
                <div>
                  <p className="strong">
                    {selected.name}{" "}
                    <span className="block font-medium text-[var(--ink-3)] sm:inline">
                      {selected.role}
                    </span>
                  </p>
                  <p className="sm text-[var(--ink-3)]">
                    {selected.os} ·{" "}
                    {selected.status === "offline"
                      ? "Collector unreachable"
                      : `Up ${selected.uptime}`}
                  </p>
                </div>
                {selected.status !== "offline" && (
                  <Sparkline
                    points={history}
                    color={isStreaming ? meterFill(cpu) : "var(--ink-3)"}
                  />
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
                      <Meter percent={metric.value} segments={9} decorative />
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
            </div>

            <div className="mt-5 border-t border-[var(--hairline)]">
              {scenario.lanes.map((lane) => (
                <div
                  key={lane.id}
                  className="border-b border-[var(--hairline)] py-3 last:border-b-0 last:pb-0"
                >
                  <div className="flex items-center justify-between gap-4">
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
                      onClick={() => setSelectedLaneLink({ id: lane.id, url: lane.deepLink })}
                      className="btn btn-plain btn-sm shrink-0"
                    >
                      Open T3
                    </button>
                  </div>
                  {selectedLaneLink?.id === lane.id && (
                    <p className="code mt-2 break-all text-[var(--accent-text)]" role="status">
                      In the app this opens: {selectedLaneLink.url}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* iPhone companion: a framed device on desktop, a plain card on mobile */}
          <div className="phone p-5 lg:order-1 lg:col-span-5 lg:mx-auto lg:mt-8 lg:w-full lg:max-w-[352px] lg:self-stretch lg:px-6 lg:pt-5">
            <div
              className="sm mb-6 hidden items-center justify-between font-bold lg:flex"
              aria-hidden="true"
            >
              <span>
                {clock.hour}:{clock.minute}
              </span>
              <span className="h-[26px] w-[92px] rounded-full bg-[var(--bezel)]" />
              <span>5G</span>
            </div>
            <p className="text-[1.75rem] font-extrabold leading-none tracking-[-0.035em]">Quotas</p>
            <p className="sm mt-2 text-[var(--ink-3)]">
              {peakQuota.label} resets in{" "}
              <span className="strong" data-countdown>
                {formatCountdown(secondsLeft(peakQuota.resetsIn, elapsed))}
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
                  <Meter percent={quota.used} segments={20} decorative />
                  <p className="sm mt-1.5 text-[var(--ink-3)]">
                    {quota.window} · resets in{" "}
                    {formatRemaining(secondsLeft(quota.resetsIn, elapsed))}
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

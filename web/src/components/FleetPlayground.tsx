import { useEffect, useRef, useState } from "react";
import {
  alertsOf,
  burnQuota,
  clock,
  createSim,
  duration,
  leakMemory,
  nextToBurn,
  reconcile,
  restart,
  type SimAccount,
  type SimMachine,
  step,
  unplug,
} from "../lib/fleet-sim";
import {
  addMachine,
  clampAccounts,
  decodeFleet,
  DEFAULT_FLEET,
  encodeFleet,
  type FleetSpec,
  MACHINE_KINDS,
  MACHINE_TYPES,
  MAX_ACCOUNTS,
  MAX_MACHINES,
  slug,
  uniqueName,
} from "../lib/fleet-spec";
import { useCopy } from "../lib/use-copy";
import FleetSetup from "./FleetSetup";
import Meter, { MenuBarGlyph, meterFill, meterText } from "./Meter";

const TONE_COLOR = { ok: "var(--ok-fill)", warn: "var(--warn-fill)", crit: "var(--crit-fill)" };

function Sparkline({ points }: { points: number[] }) {
  const line = points
    .map((v, i) => `${((i / (points.length - 1)) * 88).toFixed(1)},${(24 - v * 0.22).toFixed(1)}`)
    .join(" ");
  return (
    <svg width="88" height="26" viewBox="0 0 88 26" aria-hidden="true" className="shrink-0">
      <polyline
        points={line}
        fill="none"
        stroke={meterFill(points[points.length - 1])}
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function PlusIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" className="shrink-0" aria-hidden="true">
      <path d="M7 2v10M2 7h10" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

interface MachineCellProps {
  machine: SimMachine;
  wide: boolean;
  removable: boolean;
  onRename: (name: string) => void;
  onLeak: () => void;
  onUnplug: () => void;
  onRestart: () => void;
  onRemove: () => void;
}

function MachineCell({ machine, wide, removable, onRename, ...on }: MachineCellProps) {
  const { name } = machine;
  const type = MACHINE_TYPES[machine.kind];
  const [draft, setDraft] = useState(name);
  useEffect(() => setDraft(name), [name]);

  function commit() {
    const wanted = slug(draft);
    if (wanted && wanted !== name) onRename(wanted);
    else setDraft(name);
  }

  const vitals = [
    { label: "CPU", value: Math.round(machine.cpu) },
    { label: "RAM", value: Math.round(machine.ram) },
    { label: "Disk", value: Math.round(machine.disk) },
    ...(machine.gpu === null ? [] : [{ label: "GPU", value: Math.round(machine.gpu) }]),
  ];

  return (
    <li
      data-machine={name}
      className={`flex min-w-0 flex-col bg-[var(--surface-2)] px-4 pt-4 pb-1 sm:px-5 ${wide ? "sm:col-span-2" : ""}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span
              className="dot"
              style={{ backgroundColor: machine.online ? TONE_COLOR.ok : TONE_COLOR.crit }}
            />
            <input
              className="name-field strong"
              aria-label={`Name of ${name}`}
              value={draft}
              maxLength={32}
              spellCheck={false}
              autoCapitalize="off"
              autoComplete="off"
              onChange={(e) => setDraft(e.target.value)}
              onBlur={commit}
              onKeyDown={(e) => e.key === "Enter" && commit()}
            />
          </div>
          <p className="sm mt-1 text-[var(--ink-3)]">
            {type.label}, {type.spec}
          </p>
        </div>
        {machine.online && <Sparkline points={machine.history} />}
      </div>

      {machine.online ? (
        <div
          className="mt-4 grid gap-x-4"
          style={{ gridTemplateColumns: `repeat(${vitals.length}, minmax(0, 1fr))` }}
        >
          {vitals.map((v) => (
            <div key={v.label}>
              <p className="sm mb-1.5 flex items-baseline justify-between">
                <span className="font-medium text-[var(--ink-3)]">{v.label}</span>
                <span className="font-extrabold" style={{ color: meterText(v.value) }}>
                  {v.value}%
                </span>
              </p>
              <Meter percent={v.value} segments={8} decorative />
            </div>
          ))}
        </div>
      ) : (
        <p className="notice notice-crit mt-3">
          <span className="font-bold">Not answering.</span> Last seen{" "}
          {Math.max(1, machine.silentFor)} min ago, units unverified.
        </p>
      )}

      <div className="mt-auto flex flex-wrap gap-x-5 pt-1.5">
        {machine.online ? (
          <>
            <button
              type="button"
              className="quiet-action"
              disabled={machine.leaking}
              onClick={on.onLeak}
            >
              {machine.leaking ? "Leaking memory" : "Leak memory"}
            </button>
            <button type="button" className="quiet-action" onClick={on.onUnplug}>
              Unplug
            </button>
          </>
        ) : (
          <button type="button" className="quiet-action" onClick={on.onRestart}>
            Restart
          </button>
        )}
        {removable && (
          <button
            type="button"
            className="quiet-action ml-auto"
            aria-label={`Remove ${name}`}
            onClick={on.onRemove}
          >
            Remove
          </button>
        )}
      </div>
    </li>
  );
}

function QuotaRing({ account }: { account: SimAccount }) {
  const used = Math.floor(account.used);
  return (
    <li className="flex flex-col items-center text-center" data-account={account.id}>
      <div className="relative">
        <svg
          width="84"
          height="84"
          viewBox="0 0 84 84"
          role="img"
          aria-label={`${account.label}: ${used} percent used`}
        >
          <circle cx="42" cy="42" r="36" fill="none" stroke="var(--track)" strokeWidth="9" />
          <circle
            className="ring-value"
            cx="42"
            cy="42"
            r="36"
            fill="none"
            stroke={meterFill(used)}
            strokeWidth="9"
            strokeLinecap="round"
            pathLength="100"
            strokeDasharray="100"
            strokeDashoffset={100 - account.used}
            opacity={account.used < 1 ? 0 : 1}
            transform="rotate(-90 42 42)"
          />
        </svg>
        <span
          className="absolute inset-0 grid place-items-center font-extrabold"
          style={{ color: meterText(used) }}
          aria-hidden="true"
        >
          {used}%
        </span>
      </div>
      <p className="sm strong mt-2">{account.label}</p>
      <p className="sm text-[var(--ink-3)]">{duration(account.resetsIn)} left</p>
    </li>
  );
}

interface StepperProps {
  label: string;
  value: number;
  onChange: (next: number) => void;
}

function Stepper({ label, value, onChange }: StepperProps) {
  return (
    <div className="flex items-center justify-between gap-3" role="group" aria-label={label}>
      <span className="sm font-semibold">{label}</span>
      <span className="flex items-center">
        <button
          type="button"
          className="step-button"
          aria-label={`Fewer ${label}`}
          disabled={value === 0}
          onClick={() => onChange(clampAccounts(value - 1))}
        >
          <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
            <path d="M2 7h10" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
        </button>
        <output className="strong w-6 text-center">{value}</output>
        <button
          type="button"
          className="step-button"
          aria-label={`More ${label}`}
          disabled={value === MAX_ACCOUNTS}
          onClick={() => onChange(clampAccounts(value + 1))}
        >
          <PlusIcon />
        </button>
      </span>
    </div>
  );
}

export default function FleetPlayground() {
  const [spec, setSpec] = useState<FleetSpec>(DEFAULT_FLEET);
  const [sim, setSim] = useState(() => createSim(DEFAULT_FLEET));
  const [running, setRunning] = useState(true);
  const [copyState, copy] = useCopy();
  const stage = useRef<HTMLDivElement>(null);

  // A shared link carries the fleet in the hash, which no element matches, so scroll by hand.
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) setRunning(false);
    function openSharedFleet() {
      const shared = decodeFleet(window.location.hash);
      if (!shared) return;
      setSpec(shared);
      setSim(createSim(shared));
      document.getElementById("playground")?.scrollIntoView();
    }
    openSharedFleet();
    window.addEventListener("hashchange", openSharedFleet);
    return () => window.removeEventListener("hashchange", openSharedFleet);
  }, []);

  // One second is one simulated minute, and only while someone can see it.
  useEffect(() => {
    if (!running || !stage.current) return;
    let visible = false;
    const observer = new IntersectionObserver((entries) => {
      visible = entries[entries.length - 1].isIntersecting;
    });
    observer.observe(stage.current);
    const timer = window.setInterval(() => {
      if (visible && !document.hidden) setSim(step);
    }, 1000);
    return () => {
      observer.disconnect();
      window.clearInterval(timer);
    };
  }, [running]);

  function change(next: FleetSpec) {
    setSpec(next);
    setSim((s) => reconcile(s, next));
  }

  function rename(index: number, wanted: string) {
    const taken = spec.machines.filter((_, i) => i !== index).map((m) => m.name);
    const name = uniqueName(wanted, taken);
    change({ ...spec, machines: spec.machines.map((m, i) => (i === index ? { ...m, name } : m)) });
  }

  function share() {
    const url = new URL(`/#${encodeFleet(spec)}`, window.location.href).href;
    window.history.replaceState(null, "", url);
    void copy(url);
  }

  const alerts = alertsOf(sim);
  const online = sim.machines.filter((m) => m.online).length;
  const full = spec.machines.length >= MAX_MACHINES;

  return (
    <div>
      <div className="face overflow-hidden" ref={stage} data-testid="fleet-stage">
        <div className="flex flex-wrap items-center justify-between gap-x-6 border-b border-[var(--hairline)] px-4 py-1.5 sm:px-5">
          <p className="flex items-center gap-3">
            <span
              className="strong flex items-center gap-2"
              style={alerts.length > 0 ? { color: "var(--crit)" } : undefined}
            >
              <MenuBarGlyph />
              {online}/{sim.machines.length}
            </span>
            <span className="sm text-[var(--ink-3)]">
              Simulated night, <time data-testid="sim-clock">{clock(sim.minute)}</time>
            </span>
          </p>
          <div className="flex items-center gap-x-5">
            <button type="button" className="quiet-action" onClick={() => setRunning((v) => !v)}>
              {running ? "Pause" : "Run"}
            </button>
            <button type="button" className="quiet-action" onClick={share}>
              {copyState === "copied"
                ? "Link copied"
                : copyState === "failed"
                  ? "Link is in the address bar"
                  : "Share this fleet"}
            </button>
          </div>
        </div>

        <div className="grid lg:grid-cols-12">
          <div className="min-w-0 lg:col-span-8 lg:border-r lg:border-[var(--hairline)]">
            <div
              role="group"
              aria-label="Add a machine"
              className="grid grid-cols-2 gap-x-3 border-b border-[var(--hairline)] bg-[var(--surface-1)] px-4 py-1.5 sm:grid-cols-3 sm:px-5"
            >
              {MACHINE_KINDS.map((kind) => (
                <button
                  key={kind}
                  type="button"
                  className="quiet-action"
                  aria-label={`Add ${MACHINE_TYPES[kind].label}`}
                  disabled={full}
                  onClick={() => change(addMachine(spec, kind))}
                >
                  <PlusIcon />
                  {MACHINE_TYPES[kind].label}
                </button>
              ))}
            </div>
            <ul className="grid gap-px bg-[var(--hairline)] sm:grid-cols-2" aria-label="Machines">
              {sim.machines.map((machine, i) => (
                <MachineCell
                  key={i}
                  machine={machine}
                  wide={i === sim.machines.length - 1 && i % 2 === 0}
                  removable={sim.machines.length > 1}
                  onRename={(name) => rename(i, name)}
                  onLeak={() => setSim((s) => leakMemory(s, machine.name))}
                  onUnplug={() => setSim((s) => unplug(s, machine.name))}
                  onRestart={() => setSim((s) => restart(s, machine.name))}
                  onRemove={() =>
                    change({ ...spec, machines: spec.machines.filter((_, x) => x !== i) })
                  }
                />
              ))}
            </ul>
            {sim.events.length > 0 && (
              <ol
                className="sm space-y-2 border-t border-[var(--hairline)] p-4 sm:p-5"
                aria-label="Event log"
              >
                {sim.events.map((event) => (
                  <li key={`${event.at}-${event.text}`} className="flex items-baseline gap-2.5">
                    <time className="text-[var(--ink-3)]">{clock(event.at)}</time>
                    <span className="dot" style={{ backgroundColor: TONE_COLOR[event.tone] }} />
                    <span>{event.text}</span>
                  </li>
                ))}
              </ol>
            )}
          </div>

          <div className="flex min-w-0 flex-col border-t border-[var(--hairline)] lg:col-span-4 lg:border-t-0">
            <div className="p-4 sm:p-5">
              <h3 className="strong">AI quotas</h3>
              {sim.accounts.length > 0 && (
                <ul className="mt-4 grid grid-cols-3 gap-x-2 gap-y-5" aria-label="Quotas">
                  {sim.accounts.map((account) => (
                    <QuotaRing key={account.id} account={account} />
                  ))}
                </ul>
              )}
              <div className="mt-4">
                <Stepper
                  label="Claude accounts"
                  value={spec.claude}
                  onChange={(claude) => change({ ...spec, claude })}
                />
                <Stepper
                  label="Codex accounts"
                  value={spec.codex}
                  onChange={(codex) => change({ ...spec, codex })}
                />
              </div>
              <button
                type="button"
                className="btn btn-plain btn-sm mt-3 w-full"
                disabled={!nextToBurn(sim)}
                onClick={() => setSim(burnQuota)}
              >
                Burn a quota
              </button>
            </div>

            <div className="flex-1 border-t border-[var(--hairline)] p-4 sm:p-5">
              <h3 className="strong">What your Mac would say</h3>
              {alerts.length === 0 ? (
                <p className="sm mt-2 text-[var(--ink-3)]">All quiet. Break something.</p>
              ) : (
                <ul className="sm mt-2 space-y-2" aria-label="Alerts">
                  {alerts.map((alert) => (
                    <li
                      key={alert.id}
                      className="font-semibold"
                      style={{
                        color: alert.severity === "critical" ? "var(--crit)" : "var(--warn)",
                      }}
                    >
                      {alert.text}
                    </li>
                  ))}
                </ul>
              )}
              <p className="sr-only" role="status">
                {sim.events[0]?.text}
              </p>
            </div>
          </div>
        </div>
      </div>
      <p className="sm mt-4 text-[var(--ink-3)]">
        A simulation that runs in your browser. Nothing you type here is sent anywhere.
      </p>

      <FleetSetup spec={spec} />
    </div>
  );
}

import { useEffect, useRef } from "react";
import { clamp, pinProgress, range } from "../lib/scroll-engine";
import { MenuBarGlyph } from "./Meter";

/**
 * One night on strip-chart paper. Scrolling moves the recorder head from 23:40 to 02:10 while the
 * iPhone beside it shows exactly what FleetHUD would have shown at that minute.
 * Server-rendered with the full night drawn, so it reads without JS and under reduced motion.
 * Scroll writes straight to the DOM: no React re-render per frame.
 */

const START = 23 * 60 + 40;
const SPAN = 150;
const OFFLINE_AT = 143; // 02:03
const RESET_AT = 190; // 02:50, minutes after 23:40
const SAMPLES = 300;

const wobble = (m: number, seed: number) =>
  Math.sin(m * 0.9 + seed) * 1.6 + Math.sin(m * 0.37 + seed * 2.1) * 2.1;
const ramp = (m: number, a: number, b: number, from: number, to: number) => {
  const t = clamp((m - a) / (b - a));
  return from + (to - from) * t * t * (3 - 2 * t);
};

interface Channel {
  name: string;
  signal: string;
  color: string;
  /** Paper scale, so each trace uses its lane. */
  scale: [number, number];
  limit?: number;
  value: (minute: number) => number | null;
}

const CHANNELS: Channel[] = [
  {
    name: "worker-01",
    signal: "RAM",
    color: "var(--crit-fill)",
    scale: [40, 100],
    limit: 88,
    value: (m) => (m >= OFFLINE_AT ? null : ramp(m, 55, 138, 54, 96) + wobble(m, 1) * 0.8),
  },
  {
    name: "Claude Max A",
    signal: "5-hour window",
    color: "var(--warn-fill)",
    scale: [52, 100],
    limit: 88,
    value: (m) => 61 + 36 * clamp(m / OFFLINE_AT) ** 1.5,
  },
  {
    name: "ci-node",
    signal: "CPU",
    color: "var(--ok-fill)",
    scale: [0, 72],
    value: (m) =>
      16 + 48 * Math.max(0, Math.sin(m / 11)) ** 3 * (m < 104 ? 1 : 0.15) + wobble(m, 3),
  },
  {
    name: "macbook-m4",
    signal: "CPU",
    color: "var(--ink-3)",
    scale: [0, 50],
    value: (m) => ramp(m, 6, 22, 34, 9) + wobble(m, 5) * 0.7,
  },
];

const BEATS = [
  { at: 0, time: "23:40", text: "You close the laptop. Four lanes keep running across the fleet." },
  { at: 62, time: "00:42", text: "The integration suite starts eating RAM on worker-01." },
  { at: 113, time: "01:33", text: "Claude Max A passes 85% of its 5-hour window." },
  {
    at: OFFLINE_AT,
    time: "02:03",
    text: "worker-01 stops answering. Your phone says so, and the chart shows a gap instead of a made-up number.",
  },
];

/** y in percent from the top of the lane, keeping traces clear of the label. */
const yOf = ({ scale: [lo, hi] }: Channel, value: number) => 92 - ((value - lo) / (hi - lo)) * 60;

function tracePath(channel: Channel): string {
  let d = "";
  for (let i = 0; i <= SAMPLES; i++) {
    const v = channel.value((i / SAMPLES) * SPAN);
    if (v === null) break;
    d += `${i ? "L" : "M"}${((i / SAMPLES) * 1000).toFixed(1)} ${yOf(channel, v).toFixed(2)}`;
  }
  return d;
}

const PATHS = CHANNELS.map(tracePath);

function clock(minute: number): string {
  const t = Math.floor(START + minute) % 1440;
  return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
}

const readout = (channel: Channel, minute: number) => {
  const v = channel.value(minute);
  return v === null ? "no data" : `${Math.round(v)}%`;
};

const resetLabel = (minute: number) => {
  const left = Math.max(0, Math.floor(RESET_AT - minute));
  return left >= 60 ? `${Math.floor(left / 60)}h ${left % 60}m` : `${left}m`;
};

export default function NightRecorder() {
  const rootRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const all = <T extends HTMLElement>(name: string) =>
      Array.from(root.querySelectorAll<T>(`[data-${name}]`));
    const setText = (el: Element | undefined, text: string) => {
      if (el && el.textContent !== text) el.textContent = text;
    };
    const paper = all("paper")[0];
    const pens = all("pen");
    const values = all("value");
    const captions = all("caption");
    const notes = all("note");
    const clocks = all("clock");
    const [quota] = all("quota");
    const [reset] = all("reset");
    const [hosts] = all("hosts");
    const [lockDate] = all("lockdate");
    const pinned = window.matchMedia("(min-width: 1024px) and (min-height: 720px)");
    root.dataset.live = "";

    let last = -1;
    const render = (p: number) => {
      const minute = p * SPAN;
      root.style.setProperty("--p", p.toFixed(4));
      CHANNELS.forEach((channel, i) => {
        const v = channel.value(minute);
        pens[i].style.visibility = v === null ? "hidden" : "visible";
        if (v !== null) pens[i].style.top = `${yOf(channel, v).toFixed(2)}%`;
        setText(values[i], readout(channel, minute));
        values[i].style.color =
          v === null || (channel.limit && v >= channel.limit) ? "var(--crit)" : "var(--ink-1)";
      });
      const beat = BEATS.findLastIndex((b) => minute >= b.at);
      captions.forEach((el, i) => (el.dataset.on = String(i === beat)));
      notes.forEach((el) => (el.dataset.on = String(minute >= Number(el.dataset.note))));
      clocks.forEach((el) => setText(el, clock(minute)));
      setText(lockDate, START + minute >= 1440 ? "Wednesday 23 December" : "Tuesday 22 December");
      setText(quota, readout(CHANNELS[1], minute));
      setText(reset, resetLabel(minute));
      setText(hosts, minute >= OFFLINE_AT ? "3/4 online" : "4/4 online");
    };

    const measureAndRender = () => {
      let p: number;
      if (pinned.matches) {
        p = range(pinProgress(root).p, 0.04, 0.9);
      } else {
        // Unpinned on small or short viewports: chart draws itself while crossing the viewport
        const rect = paper.getBoundingClientRect();
        p = range(window.innerHeight * 0.85 - rect.top, 0, window.innerHeight * 0.62);
      }
      if (Math.abs(p - last) < 0.0002) return;
      last = p;
      render(p);
    };

    let rafId = 0;
    const schedule = () => {
      if (rafId) return;
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        measureAndRender();
      });
    };

    measureAndRender();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule, { passive: true });
    return () => {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <section id="night" ref={rootRef} className="recorder band band-raised !py-0">
      <div className="recorder-pin">
        <div className="wrap">
          <div className="grid gap-x-12 gap-y-4 lg:grid-cols-12">
            <h2 className="heading lg:col-span-7">One night, four machines, no guessing</h2>
            <ol className="night-captions space-y-3 lg:col-span-5 lg:col-start-8 lg:space-y-0 lg:pt-1.5">
              {BEATS.map((beat) => (
                <li key={beat.time} data-caption className="night-caption lg:min-h-[4.8em]">
                  <span className="strong">{beat.time}</span> {beat.text}
                </li>
              ))}
            </ol>
            <ol className="sr-only" aria-label="Full overnight timeline">
              {BEATS.map((beat) => (
                <li key={`sr-${beat.time}`}>
                  {beat.time}: {beat.text}
                </li>
              ))}
            </ol>
          </div>

          <div className="mt-8 grid items-center gap-8 lg:grid-cols-12 lg:gap-12">
            <div className="lg:col-span-8">
              <div data-paper className="recorder-paper">
                {CHANNELS.map((channel, i) => {
                  const end = channel.value(SPAN);
                  return (
                    <div key={channel.name} className="recorder-lane">
                      {channel.limit && (
                        <svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true">
                          <line
                            x1="0"
                            x2="1000"
                            y1={yOf(channel, channel.limit)}
                            y2={yOf(channel, channel.limit)}
                            stroke="var(--crit-fill)"
                            strokeWidth="1"
                            strokeDasharray="5 5"
                            opacity="0.55"
                            vectorEffect="non-scaling-stroke"
                          />
                        </svg>
                      )}
                      <div className="recorder-ink">
                        <svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true">
                          <path
                            d={PATHS[i]}
                            fill="none"
                            stroke={channel.color}
                            strokeWidth="2.25"
                            strokeLinejoin="round"
                            vectorEffect="non-scaling-stroke"
                          />
                        </svg>
                        {end === null && (
                          <span
                            className="recorder-gap"
                            style={{ left: `${(OFFLINE_AT / SPAN) * 100}%` }}
                          />
                        )}
                      </div>
                      <p className="recorder-label">
                        <span className="strong">{channel.name}</span>
                        <span className="text-[var(--ink-3)]">{channel.signal}</span>
                        <span
                          data-value
                          className="font-extrabold"
                          style={{
                            color:
                              end === null || (channel.limit && end >= channel.limit)
                                ? "var(--crit)"
                                : "var(--ink-1)",
                          }}
                        >
                          {readout(channel, SPAN)}
                        </span>
                      </p>
                      <span
                        data-pen
                        className="recorder-pen"
                        aria-hidden="true"
                        style={{
                          color: channel.color,
                          top: `${yOf(channel, end ?? 0)}%`,
                          visibility: end === null ? "hidden" : "visible",
                        }}
                      />
                    </div>
                  );
                })}
                <span className="recorder-head" aria-hidden="true" />
              </div>
              <div
                className="sm mt-2.5 flex justify-between font-semibold text-[var(--ink-3)]"
                aria-hidden="true"
              >
                {[0, 30, 60, 90, 120, 150].map((m, i) => (
                  <span key={m} className={i % 5 ? "max-sm:hidden" : undefined}>
                    {clock(m)}
                  </span>
                ))}
              </div>
            </div>

            {/* The same minute on an iPhone Lock Screen */}
            <div className="lock mx-auto w-full max-w-[330px] p-4 pb-5 lg:col-span-4">
              <p data-lockdate className="sm pt-3 text-center font-semibold text-[var(--ink-1)]">
                Wednesday 23 December
              </p>
              <p
                data-clock
                className="text-center text-[4.25rem] font-bold leading-none tracking-[-0.045em] text-[var(--ink-1)]"
              >
                {clock(SPAN)}
              </p>
              <div className="sm mx-auto mt-4 w-fit text-center font-semibold text-[var(--ink-1)]">
                <p className="flex items-center justify-center gap-2">
                  <MenuBarGlyph />
                  <span data-hosts>3/4 online</span>
                </p>
                <p>
                  Claude <span data-quota>{readout(CHANNELS[1], SPAN)}</span>, resets in{" "}
                  <span data-reset>{resetLabel(SPAN)}</span>
                </p>
              </div>
              <div className="mt-6 flex min-h-[226px] flex-col justify-end gap-2.5">
                <div data-note={OFFLINE_AT} className="lock-note sm p-3.5">
                  <p className="strong flex justify-between">
                    worker-01 is offline
                    <span className="font-medium text-[var(--ink-2)]">02:03</span>
                  </p>
                  <p>Last RAM reading 96%. 2 units unverified.</p>
                  <p className="mt-1 font-semibold text-[var(--accent-text)]">
                    Open the OOM lane in T3 Code
                  </p>
                </div>
                <div data-note={113} className="lock-note sm p-3.5">
                  <p className="strong flex justify-between">
                    Claude Max A at 86%
                    <span className="font-medium text-[var(--ink-2)]">01:33</span>
                  </p>
                  <p>Window resets at 02:50.</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

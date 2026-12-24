/** The arithmetic behind the live demo widget: pure, so what moves on screen can be tested. */

/** The fixtures say "1h 42m"; starting a few seconds later keeps that label true at first paint. */
const HEAD_START_SECONDS = 18;
/** A new reading arrives every other second. */
export const READING_EVERY_SECONDS = 2;
const MENU_CLOCK_START_MINUTES = 9 * 60 + 41;

/** "1h 42m" or "55m" to seconds. */
export function parseDuration(label: string): number {
  const hours = Number(/(\d+)h/.exec(label)?.[1] ?? 0);
  const minutes = Number(/(\d+)m/.exec(label)?.[1] ?? 0);
  return hours * 3600 + minutes * 60;
}

export function secondsLeft(label: string, elapsed: number): number {
  return Math.max(0, parseDuration(label) + HEAD_START_SECONDS - elapsed);
}

/** 6138 to "1:42:18", for the one countdown that shows seconds. */
export function formatCountdown(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  return `${h}:${String(m).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}

/** 6138 to "1h 42m", so every row agrees with the countdown above it. */
export function formatRemaining(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

export function demoClock(elapsed: number): { hour: number; minute: string } {
  const total = MENU_CLOCK_START_MINUTES + Math.floor(elapsed / 60);
  return { hour: Math.floor(total / 60) % 24, minute: String(total % 60).padStart(2, "0") };
}

/**
 * One reading near its base value. Reading 0 is the fixture itself, so the server and the first
 * paint match. The swing stays within 5 points, which keeps "All green" below the amber limit.
 */
export function readingAt(base: number, seed: number, reading: number): number {
  if (reading <= 0) return base;
  const swing = Math.sin(reading * 0.9 + seed) * 3 + Math.sin(reading * 0.37 + seed * 2.1) * 2;
  return Math.min(99, Math.max(1, base + Math.round(swing)));
}

/** The recorded past with every reading since, oldest first, scrolled to a fixed length. */
export function rollingHistory(
  past: readonly number[],
  base: number,
  seed: number,
  reading: number,
): number[] {
  const from = Math.max(1, reading - past.length + 1);
  const fresh: number[] = [];
  for (let r = from; r <= reading; r++) fresh.push(readingAt(base, seed, r));
  return [...past, ...fresh].slice(-past.length);
}

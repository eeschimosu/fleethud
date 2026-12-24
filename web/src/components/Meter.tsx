/** Sage while normal, amber near the limit, red when someone has to act. Mirrors SiennaTheme.swift. */
export function meterFill(percent: number): string {
  if (percent >= 88) return "var(--crit-fill)";
  if (percent >= 74) return "var(--warn-fill)";
  return "var(--ok-fill)";
}

export function meterText(percent: number): string {
  if (percent >= 88) return "var(--crit)";
  if (percent >= 74) return "var(--warn)";
  return "var(--ink-1)";
}

export default function Meter({
  percent,
  segments = 16,
  decorative = false,
}: {
  percent: number;
  segments?: number;
  decorative?: boolean;
}) {
  const filled = Math.round((Math.min(100, Math.max(0, percent)) / 100) * segments);
  return (
    <div
      className="meter"
      role={decorative ? undefined : "img"}
      aria-hidden={decorative ? "true" : undefined}
      aria-label={decorative ? undefined : `${Math.round(percent)} percent`}
    >
      {Array.from({ length: segments }).map((_, index) => (
        <span
          key={index}
          style={index < filled ? { backgroundColor: meterFill(percent) } : undefined}
        />
      ))}
    </div>
  );
}

/** The three-bar brand glyph, drawn the way macOS tints a template icon in the menu bar. */
export function MenuBarGlyph() {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      <circle cx="2.8" cy="4.4" r="1.7" />
      <rect x="1.2" y="8.6" width="3.2" height="6" rx="1" />
      <rect x="6.4" y="5.2" width="3.2" height="9.4" rx="1" />
      <rect x="11.6" y="1.6" width="3.2" height="13" rx="1" />
    </svg>
  );
}

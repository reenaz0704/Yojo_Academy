"use client";
// AI accelerator chip: circuit traces route data from the pins into the die. Traces draw themselves as the
// section scrolls in (via .in), pulses travel along them, and hovering the chip overclocks it.
const TRACES = [
  "M40 70 H150 V130 H210", "M40 120 H120 V170 H210", "M40 230 H130 V210 H210", "M40 280 H160 V250 H210",
  "M560 70 H450 V130 H390", "M560 120 H480 V170 H390", "M560 230 H470 V210 H390", "M560 280 H440 V250 H390",
  "M220 20 V80 H260 V110", "M300 20 V110", "M380 20 V80 H340 V110", "M220 340 V280 H260 V270", "M300 340 V270", "M380 340 V280 H340 V270",
];

export default function AIChip() {
  return (
    <div className="chip-stage" data-sr>
      <svg viewBox="0 0 600 360" className="ai-chip" role="img" aria-label="AI cryptography chip">
        <defs>
          <linearGradient id="die" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="var(--panel-hi)" /><stop offset=".5" stopColor="var(--surface)" /><stop offset="1" stopColor="var(--emerald)" /></linearGradient>
          <radialGradient id="coreGlow"><stop offset="0" stopColor="var(--btn-hi)" /><stop offset=".35" stopColor="var(--lime)" /><stop offset="1" stopColor="var(--toxic)" stopOpacity="0" /></radialGradient>
        </defs>
        {TRACES.map((d, i) => <path key={i} d={d} className="trace" style={{ ["--t" as any]: i }} />)}
        {TRACES.map((d, i) => <path key={`p${i}`} d={d} className="pulse" style={{ ["--t" as any]: i }} />)}
        {Array.from({ length: 10 }).map((_, i) => <rect key={`l${i}`} x="198" y={118 + i * 14} width="12" height="4" className="pin" />)}
        {Array.from({ length: 10 }).map((_, i) => <rect key={`r${i}`} x="390" y={118 + i * 14} width="12" height="4" className="pin" />)}
        <rect x="210" y="110" width="180" height="160" rx="6" fill="url(#die)" className="die" />
        <rect x="222" y="122" width="156" height="136" rx="3" fill="none" stroke="rgba(var(--lime-rgb), .25)" />
        {Array.from({ length: 6 }).map((_, r) => Array.from({ length: 6 }).map((_, c) => (
          <rect key={`${r}-${c}`} x={236 + c * 22} y={136 + r * 18} width="14" height="10" rx="1.5" className="cell" style={{ ["--c" as any]: (r * 6 + c) % 9 }} />
        )))}
        <circle cx="300" cy="190" r="46" fill="url(#coreGlow)" className="chip-core" />
        <text x="300" y="186" textAnchor="middle" className="chip-label">YOJO · NPU</text>
        <text x="300" y="202" textAnchor="middle" className="chip-sub">AES-256 · SHA-3 · ECC</text>
      </svg>
    </div>
  );
}

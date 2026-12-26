"use client";
// The format as a game map: four tiers light up one by one as the path scrolls into view (--p from ScrollFX).
const LEVELS = [
  { n: "01", tier: "Easy", pts: 100, count: 3, desc: "Warm-up recon. Learn the tools, read the evidence, grab quick flags." },
  { n: "02", tier: "Medium", pts: 250, count: 3, desc: "Real investigation. Correlate logs, crack weak crypto, chain clues." },
  { n: "03", tier: "Hard", pts: 500, count: 3, desc: "Elite ops. Multi-stage intrusions and broken constructions." },
  { n: "04", tier: "Extreme", pts: 950, count: 1, desc: "The boss level. One challenge, the biggest prize on the board." },
];
export default function LevelPath() {
  return (
    <div className="lvl-path" data-progress>
      <div className="lvl-rail"><span /></div>
      {LEVELS.map((l, i) => (
        <div key={l.n} className={`lvl lvl-${l.tier.toLowerCase()}`} style={{ ["--k" as any]: i }}>
          <div className="lvl-node">{l.n}</div>
          <div className="lvl-card">
            <div className="lvl-top"><b>{l.tier}</b><span>{l.count} × {l.pts} PTS</span></div>
            <p>{l.desc}</p>
          </div>
        </div>
      ))}
      <div className="lvl-total">TOTAL ON THE BOARD · <b>3500 PTS</b></div>
    </div>
  );
}

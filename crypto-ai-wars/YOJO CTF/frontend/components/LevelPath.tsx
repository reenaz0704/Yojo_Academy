"use client";
// The 17 labs as a game map: four stages light up one by one as the path scrolls into view (--p from ScrollFX).
const LEVELS = [
  { n: "01", css: "easy", stage: "Stage 1", labs: "Labs 1 to 2", pts: "200 to 250", desc: "The warm-up. You get only one attempt at each, so check before you submit." },
  { n: "02", css: "medium", stage: "Stage 2", labs: "Labs 3 to 8", pts: "300 to 550", desc: "The longest stretch. Look closely at every file you are given." },
  { n: "03", css: "hard", stage: "Stage 3", labs: "Lab 9", pts: "600", desc: "One mission that stands between you and the final stage." },
  { n: "04", css: "extreme", stage: "Stage 4", labs: "Labs 10 to 17", pts: "650 to 1,000", desc: "The biggest points on the board, for those who get this far." },
];
export default function LevelPath() {
  return (
    <div className="lvl-path" data-progress>
      <div className="lvl-rail"><span /></div>
      {LEVELS.map((l, i) => (
        <div key={l.n} className={`lvl lvl-${l.css}`} style={{ ["--k" as any]: i }}>
          <div className="lvl-node">{l.n}</div>
          <div className="lvl-card">
            <div className="lvl-top"><b>{l.stage}</b><span>{l.labs} · {l.pts} PTS</span></div>
            <p>{l.desc}</p>
          </div>
        </div>
      ))}
      <div className="lvl-total">TOTAL ON THE BOARD · <b>10,200 PTS</b></div>
    </div>
  );
}

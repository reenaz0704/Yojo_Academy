"use client";
// The 14 labs as a game map: four stages light up one by one as the path scrolls into view (--p from ScrollFX).
const LEVELS = [
  { n: "01", css: "easy", stage: "Phishing", labs: "Labs 1 to 2", pts: "200 to 250", desc: "Triage a mailbox and spot the hostile link. You get only one attempt at each." },
  { n: "02", css: "medium", stage: "Hidden signals", labs: "Labs 3 to 8", pts: "300 to 550", desc: "Flags hidden in images and audio. Look inside the file, then decode what you find." },
  { n: "03", css: "hard", stage: "Cipher", labs: "Lab 9", pts: "600", desc: "A scrambled flag. Work out how the letters were changed and reverse it." },
  { n: "04", css: "extreme", stage: "Network forensics", labs: "Labs 10 to 14", pts: "650 to 850", desc: "Real packet captures in Wireshark. Track logins, files and rogue accounts." },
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
      <div className="lvl-total">TOTAL ON THE BOARD · <b>7,350 PTS</b></div>
    </div>
  );
}

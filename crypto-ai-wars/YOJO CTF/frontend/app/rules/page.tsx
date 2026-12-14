"use client";
import Decrypt from "@/components/Decrypt";
import Nav from "@/components/Nav";
import Footer from "@/components/Footer";

const RULES = [
  "Flags use the format CAW{...}. Submit them exactly as recovered.",
  "All challenge data is synthetic. Do not attack the competition platform, its network, or other participants.",
  "Do not share flags or solutions during the competition. Flag sharing is grounds for disqualification after review.",
  "Automated or excessive submissions are rate-limited; repeated abuse may suspend your account.",
  "Hints cost points. A hint's cost is deducted once and never makes a challenge score negative.",
  "The scoreboard ranks by total points, then by the time the total was reached. It may be frozen near the end.",
  "AI assistance is only available when organizers enable it, and is disabled during the final competition.",
  "Organizers' decisions on scoring and conduct are final.",
];

export default function Rules() {
  return (
    <>
      <Nav />
      <main className="container" style={{ paddingTop: 28, paddingBottom: 40, maxWidth: 820 }}>
        <header className="page-head"><div className="kicker">// RULES OF ENGAGEMENT</div><h1 className="page-title"><Decrypt text="Rules" /></h1></header>
        <div className="card"><ol style={{ margin: 0, paddingLeft: 20, lineHeight: 1.9 }}>{RULES.map((r, i) => <li key={i}>{r}</li>)}</ol></div>
        <h2 style={{ marginTop: 28 }}>FAQ</h2>
        <div className="card"><p><strong>How do I download evidence?</strong><br /><span className="hint">Open a challenge and use the Download buttons. Verify the SHA-256 before analysis.</span></p>
          <p><strong>Can I use external tools?</strong><br /><span className="hint">Yes — CyberChef, Wireshark, hashcat/John and scripting are expected. The in-browser workspaces are a convenience, not a requirement.</span></p>
          <p><strong>Individual or team?</strong><br /><span className="hint">Configured by organizers. In team mode, your score is shared and membership locks when the competition starts.</span></p></div>
      </main>
      <Footer />
    </>
  );
}

"use client";
import Decrypt from "@/components/Decrypt";
import Nav from "@/components/Nav";
import Footer from "@/components/Footer";

export default function About() {
  return (
    <>
      <Nav />
      <main className="container" style={{ paddingTop: 28, paddingBottom: 40, maxWidth: 820 }}>
        <header className="page-head"><div className="kicker">// THE MISSION</div><h1 className="page-title"><Decrypt text="About Crypto AI Wars" /></h1></header>
        <p>Crypto AI Wars is a Capture The Flag competition from <strong>Yojo Solutions</strong> and <strong>Vignan Institute of Engineering</strong>, built around two disciplines: AI-powered threat detection and applied cryptography.</p>
        <div className="card"><h3>Format</h3>
          <p className="hint">A Jeopardy-style board of 10 challenges across Threat Hunting and Cryptography: 3 easy (100 pts), 3 medium (250), 3 hard (500) and 1 extreme (950) — 3500 points in total. Flags are validated server-side; the live scoreboard ranks by points, then by the time each total was reached.</p></div>
        <div className="card" style={{ marginTop: 16 }}><h3>Fair play</h3>
          <p className="hint">All evidence is synthetic. Do not attack the platform infrastructure, share flags, or brute-force submissions. Suspicious activity is reviewed by organizers before any action.</p></div>
      </main>
      <Footer />
    </>
  );
}

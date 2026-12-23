"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Radar, Lock, Trophy, Flag, Search } from "lucide-react";
import Nav from "@/components/Nav";
import Footer from "@/components/Footer";
import EntryAnimation from "@/components/EntryAnimation";
import dynamic from "next/dynamic";
import Decrypt from "@/components/Decrypt";
import BlockChain from "@/components/BlockChain";
import AIChip from "@/components/AIChip";
import HashTicker from "@/components/HashTicker";

const CryptoCore = dynamic(() => import("@/components/CryptoCore"), { ssr: false });
import { api } from "@/lib/api";

type Status = {
  name: string; phase: string; mode: string; server_time: string; timezone: string;
  starts_at: string | null; registration_closes_at: string | null; flag_format: string;
};

export default function Home() {
  const [st, setSt] = useState<Status | null>(null);
  // null while we ask the server, so a signed-in player never sees "Register Now" flash up
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  useEffect(() => {
    api.get("/auth/me").then(() => setSignedIn(true)).catch(() => setSignedIn(false));
  }, []);
  useEffect(() => { api.get<Status>("/competition/status").then(setSt).catch(() => {}); }, []);

  const days = [
    ["Day 01", "Intelligent Threat Detection", "AI-assisted SOC investigation, IOCs, log & network forensics."],
    ["Day 02", "Cryptography Challenge", "Encoding, hash cracking, broken crypto, steganography of secrets."],
    ["Day 03", "Capture The Flag", "The live Crypto AI Wars arena — 10 challenges, one scoreboard."],
  ];

  return (
    <>
      <EntryAnimation />
      <Nav />
      <main className="container">
        <section className="hero">
          <div className="hero-grid">
            <div>
              <div className="kicker reveal" style={{ ["--i" as any]: 0 }}>YOJO SOLUTIONS × VIGNAN</div>
              <h1 className="reveal hero-title" style={{ ["--i" as any]: 1 }}><Decrypt text="CRYPTO" /> <b><Decrypt text="AI" ms={1200} /></b> <Decrypt text="WARS" ms={1400} /></h1>
              <p className="tagline reveal" style={{ ["--i" as any]: 2 }}>INTELLIGENT THREAT DETECTION &amp; CRYPTOGRAPHY CHALLENGE</p>
              <p className="tagline reveal" style={{ color: "var(--accent)", marginTop: 6, ["--i" as any]: 3 }}>HUNT THE THREAT. BREAK THE CIPHER. CAPTURE THE FLAG.</p>

              <div className="row-wrap reveal" style={{ marginTop: 24, ["--i" as any]: 4 }}>
                {signedIn
                  ? <Link href="/challenges" className="btn btn-primary">Go to Challenges</Link>
                  : <Link href="/register" className="btn btn-primary" style={signedIn === null ? { visibility: "hidden" } : undefined}>Register Now</Link>}
                <Link href="/scoreboard" className="btn">View Scoreboard</Link>
              </div>
            </div>
            <div className="hero-art reveal" style={{ ["--i" as any]: 2 }} aria-hidden="true"><CryptoCore /><div className="hero-badge"><HeroEmblem /></div></div>
          </div>
        </section>
      </main>

      <HashTicker />

      <main className="container">
        <section className="feature" data-sr>
          <div className="feature-text">
            <div className="kicker">// 01 · THE LEDGER</div>
            <h2>Every flag is a block on the chain</h2>
            <p className="hint lead">Scoring is an append-only ledger: each correct flag seals a block that points to the one before it. Nothing is edited, nothing is erased. Hover a block to mine a new nonce and watch the hashes that follow it change.</p>
          </div>
          <BlockChain />
        </section>

        <section className="feature feature-flip" data-sr>
          <AIChip />
          <div className="feature-text">
            <div className="kicker">// 02 · THE NEURAL CIPHER ENGINE</div>
            <h2>AI meets cryptography</h2>
            <ul className="spec">
              <li><b>Threat hunting</b><span>AI-assisted SOC triage across logs, flows and DNS.</span></li>
              <li><b>Cryptanalysis</b><span>Classical ciphers, broken constructions, hash cracking.</span></li>
              <li><b>Server-side truth</b><span>Flags checked by constant-time HMAC: never shipped to your browser.</span></li>
            </ul>
          </div>
        </section>

        <section className="grid grid-3" data-sr>
          {days.map(([d, t, desc], i) => (
            <div key={d} className="card card-hover reveal" style={{ ["--i" as any]: i }}>
              <div className="kicker" style={{ color: "var(--accent)" }}>{d}</div>
              <h3 style={{ marginTop: 6 }}>{t}</h3>
              <p className="hint">{desc}</p>
            </div>
          ))}
        </section>

        <section style={{ marginTop: 40 }} data-sr>
          <h2>Competition categories</h2>
          <div className="grid grid-2">
            <div className="card card-hover"><div className="row"><Radar color="var(--accent)" /><h3 style={{ margin: 0 }}>Threat Hunting</h3></div>
              <p className="hint">Investigate synthetic SOC evidence — auth logs, network flows, DNS tunnels, multi-stage intrusions — and extract the indicators that lead to the flag.</p></div>
            <div className="card card-hover"><div className="row"><Lock color="var(--accent)" /><h3 style={{ margin: 0 }}>Cryptography</h3></div>
              <p className="hint">Decode layered ciphers, crack bounded hashes, exploit deliberately broken constructions, and reconstruct a final encrypted protocol.</p></div>
          </div>
        </section>

        <section style={{ marginTop: 40 }} data-sr>
          <h2>How it works</h2>
          <div className="grid grid-3">
            <div className="card card-hover"><div className="row"><Flag color="var(--accent)" size={20} /><strong>10 challenges</strong></div>
              <p className="hint">3 easy · 3 medium · 3 hard · 1 near-impossible — 3500 points on the board.</p></div>
            <div className="card card-hover"><div className="row"><Search color="var(--accent)" size={20} /><strong>Investigate</strong></div>
              <p className="hint">Download the evidence for each challenge and work it in your own tools — CyberChef, Wireshark, hashcat — then recover the flag.</p></div>
            <div className="card card-hover"><div className="row"><Trophy color="var(--accent)" size={20} /><strong>Climb the board</strong></div>
              <p className="hint">Submit flags as <code>{st?.flag_format ?? "CAW{...}"}</code>. Live ranking updates in real time.</p></div>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}

// Hero emblem: prefers a custom artwork at /brand/hero-emblem-solar.webp (drop the
// organizer-supplied shield there). Falls back to the built-in SVG shield if the
// image is missing, so the page always renders.
function HeroEmblem() {
  const [imgOk, setImgOk] = useState(true);
  if (imgOk) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img className="hero-emblem" src="/brand/hero-emblem-solar.webp" alt="Crypto AI Wars emblem"
        style={{ width: "min(340px, 74vw)", height: "auto" }} onError={() => setImgOk(false)} />
    );
  }
  return <HeroEmblemSvg />;
}

function HeroEmblemSvg() {
  return (
    <svg className="hero-emblem" viewBox="0 0 200 220" fill="none" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Crypto AI Wars emblem">
      <path d="M100 8 L180 36 V112 C180 164 146 198 100 212 C54 198 20 164 20 112 V36 Z"
        fill="var(--surface)" stroke="var(--accent)" strokeWidth="2.5" />
      <path d="M100 8 L180 36 V112 C180 164 146 198 100 212 C54 198 20 164 20 112 V36 Z"
        fill="url(#g)" opacity="0.14" />
      {/* radar rings */}
      <circle cx="100" cy="104" r="58" stroke="var(--line-strong)" strokeWidth="1.5" opacity="0.5" />
      <circle cx="100" cy="104" r="40" stroke="var(--line-strong)" strokeWidth="1.5" opacity="0.5" />
      <circle cx="100" cy="104" r="22" stroke="var(--line-strong)" strokeWidth="1.5" opacity="0.5" />
      {/* radar sweep (static wedge — motion comes from the gentle CSS float) */}
      <path d="M100 104 L100 46 A58 58 0 0 1 150 74 Z" fill="var(--accent)" opacity="0.18" />
      {/* padlock keyhole */}
      <rect x="84" y="104" width="32" height="30" rx="4" fill="var(--accent)" />
      <path d="M89 104 V95 a11 11 0 0 1 22 0 V104" stroke="var(--accent)" strokeWidth="4" fill="none" />
      <circle cx="100" cy="116" r="4.5" fill="var(--accent-contrast)" />
      <rect x="98.5" y="118" width="3" height="9" rx="1.5" fill="var(--accent-contrast)" />
      <defs>
        <linearGradient id="g" x1="20" y1="8" x2="180" y2="212" gradientUnits="userSpaceOnUse">
          <stop stopColor="var(--accent)" />
          <stop offset="1" stopColor="var(--accent)" stopOpacity="0" />
        </linearGradient>
      </defs>
    </svg>
  );
}

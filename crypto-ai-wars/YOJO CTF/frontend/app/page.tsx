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
            <div className="hero-art reveal" style={{ ["--i" as any]: 2 }} aria-hidden="true"><CryptoCore /></div>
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

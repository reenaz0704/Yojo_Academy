"use client";
import { Radar, Lock, Swords, Gamepad2, Flag, Trophy, Lightbulb, Zap, Users, ShieldCheck, Cpu, Timer } from "lucide-react";
import dynamic from "next/dynamic";
import Decrypt from "@/components/Decrypt";
import Nav from "@/components/Nav";
import Footer from "@/components/Footer";
import Points from "@/components/Points";
import LevelPath from "@/components/LevelPath";
import MerkleTree from "@/components/MerkleTree";
import HashTicker from "@/components/HashTicker";
const PeerNet = dynamic(() => import("@/components/PeerNet"), { ssr: false });

const LOOP = [
  { icon: <Swords size={20} />, title: "Enter the arena", text: "Register, log in, and your first mission is open." },
  { icon: <Gamepad2 size={20} />, title: "Start mission 1", text: "Only a correct answer opens the next one. Try as often as you need." },
  { icon: <Radar size={20} />, title: "Investigate", text: "Download the evidence and analyse it with your own tools." },
  { icon: <Flag size={20} />, title: "Capture the flag", text: "Submit CAW{...}. The server checks it instantly." },
  { icon: <Trophy size={20} />, title: "Climb the board", text: "Points land live on the scoreboard for everyone to see." },
];

export default function About() {
  return (
    <>
      <Nav />
      <main className="container" style={{ paddingTop: 28 }}>
        <section className="feature" style={{ marginTop: 10 }}>
          <div className="feature-text" data-sr>
            <div className="kicker">// THE MISSION</div>
            <h1 className="page-title"><Decrypt text="Yojo × Vignan CTF" /></h1>
            <ul className="spec">
              <li><b>What</b><span>Crypto AI Wars: a Capture The Flag cyber competition.</span></li>
              <li><b>Goal</b><span>Hunt AI-era threats and break real cryptography, under pressure.</span></li>
              <li><b>Board</b><span>20 challenges · 2 categories · 13,500 points · 1 champion.</span></li>
            </ul>
          </div>
          <div className="about-core" data-sr aria-hidden="true"><PeerNet /><span className="net-cap">64 PEERS · 1 LEDGER · 0 SINGLE POINTS OF FAILURE</span></div>
        </section>
      </main>

      <HashTicker />

      <main className="container">
        <section style={{ marginTop: 64 }}>
          <div className="kicker sec-kick" data-sr>// 01 · COMPETITION CATEGORIES</div>
          <h2 data-sr>Two battlefields</h2>
          <div className="cats">
            <div className="cat card card-hover" data-sr>
              <div className="cat-ico"><Radar size={28} /></div>
              <h3>Threat Hunting</h3>
              <ul className="ticks">
                <li>Act as an AI-assisted SOC analyst</li>
                <li>Auth logs, network flows, DNS, process trees</li>
                <li>Spot IOCs and rebuild the attack timeline</li>
                <li>Extract the indicator that leads to the flag</li>
              </ul>
            </div>
            <div className="cat card card-hover" data-sr style={{ transitionDelay: "100ms" }}>
              <div className="cat-ico"><Lock size={28} /></div>
              <h3>Cryptography</h3>
              <ul className="ticks">
                <li>Decode layered encodings and classic ciphers</li>
                <li>Crack weak hashes and leaked secrets</li>
                <li>Exploit broken constructions and bad randomness</li>
                <li>Uncover hidden data and recover the plaintext</li>
              </ul>
            </div>
          </div>
        </section>

        <section className="feature feature-flip">
          <MerkleTree />
          <div className="feature-text" data-sr>
            <div className="kicker">// 02 · THE FORMAT</div>
            <h2>Played like a game</h2>
            <ul className="spec">
              <li><b>Mission ladder</b><span>Only the first challenge is open. Each correct answer opens the next.</span></li>
              <li><b>Four stages</b><span>They get harder as you go. Topics stay secret until the start.</span></li>
              <li><b>Live scoreboard</b><span>Ranked by points, ties broken by who got there first.</span></li>
              <li><b>First blood</b><span>The first solver of each challenge is marked on the board.</span></li>
            </ul>
          </div>
        </section>

        <section style={{ marginTop: 24 }}>
          <div className="kicker sec-kick" data-sr>// 03 · THE LEVELS</div>
          <h2 data-sr>Your path to 13,500</h2>
          <LevelPath />
        </section>

        <section style={{ marginTop: 64 }}>
          <div className="kicker sec-kick" data-sr>// 04 · THE GAME LOOP</div>
          <h2 data-sr>How a round plays</h2>
          <ol className="loop">
            {LOOP.map((s, i) => (
              <li key={s.title} data-sr style={{ transitionDelay: `${i * 80}ms` }}>
                <div className="loop-ico">{s.icon}</div><b>{s.title}</b><span>{s.text}</span>
              </li>
            ))}
          </ol>
        </section>

        <section style={{ margin: "64px 0 70px" }}>
          <div className="kicker sec-kick" data-sr>// 05 · POWER-UPS & FAIR PLAY</div>
          <h2 data-sr>Know the mechanics</h2>
          <Points cols={3} items={[
            { icon: <Lightbulb size={20} />, title: "Hints", text: "Stuck? Buy a hint. Its cost is deducted once, never below zero." },
            { icon: <Zap size={20} />, title: "Speed matters", text: "Equal points? The earlier finisher ranks higher." },
            { icon: <Timer size={20} />, title: "Board freeze", text: "The scoreboard may freeze near the end for a dramatic reveal." },
            { icon: <Users size={20} />, title: "Solo or team", text: "Play alone or in a team of any size. A team shares one login and one score." },
            { icon: <Cpu size={20} />, title: "Synthetic data", text: "All evidence is made for the event. No real victims." },
            { icon: <ShieldCheck size={20} />, title: "Play clean", text: "No attacking the platform, no flag sharing, no brute force." },
          ]} />
        </section>
      </main>
      <Footer />
    </>
  );
}

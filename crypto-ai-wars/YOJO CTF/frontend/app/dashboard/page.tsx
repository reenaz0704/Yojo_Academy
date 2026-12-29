"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Radar, Lock } from "lucide-react";
import Decrypt from "@/components/Decrypt";
import HashTicker from "@/components/HashTicker";
import Nav from "@/components/Nav";
import Footer from "@/components/Footer";
import { api, ApiError } from "@/lib/api";

type Dash = { display_name: string; rank: number | null; total_competitors: number; score: number; solved: number; remaining: number; total_challenges: number; completion_pct: number; first_bloods: number; phase: string; path: string | null; };

export default function Dashboard() {
  const router = useRouter();
  const [d, setD] = useState<Dash | null>(null);
  const [certificate, setCertificate] = useState(false);

  useEffect(() => {
    api.get<Dash>("/dashboard").then(setD).catch((e) => {
      if (e instanceof ApiError && e.status === 401) router.push("/login");
    });
    api.get<{ people: { certificate: string }[] }>("/feedback").then((r) => setCertificate(r.people.some((p) => p.certificate))).catch(() => {});
  }, []);

  const kpis = d ? [
    [d.rank ? `Rank of ${d.total_competitors}` : "Rank", d.rank ? `#${d.rank}` : "—"],
    ["Score", d.score],
    ["Solved", `${d.solved}/${d.total_challenges}`],
    ["First blood", d.first_bloods],
    ["Progress", `${d.completion_pct}%`],
  ] : [];

  return (
    <>
      <Nav />
      <HashTicker />
      <main className="container" style={{ paddingTop: 28, paddingBottom: 40 }}>
        <section className="dash-head" data-sr>
          <header className="page-head">
            <div className="kicker">// OPERATIVE CONSOLE</div>
            <h1 className="page-title">{d ? <Decrypt text={d.display_name} /> : "Dashboard"}</h1>
            {d && <span className="tag cat" style={{ marginTop: 10 }}>{d.phase.replace("_", " ")}</span>}
            {d && <p style={{ margin: "10px 0 0" }}>{d.path ? <>Your path: <b>{d.path}</b>. <Link href="/path-quiz">See what it means</Link></> : <>Offensive, Defensive or GRC? <Link href="/path-quiz">Take the path quiz</Link></>}</p>}
            {certificate && <p style={{ margin: "14px 0 0" }}><Link href="/certificate" className="btn btn-primary">My certificate</Link></p>}
          </header>
          <svg className="ring" viewBox="0 0 120 120" aria-label={`Completion ${d?.completion_pct ?? 0}%`}>
            <circle cx="60" cy="60" r="50" className="ring-bg" />
            <circle cx="60" cy="60" r="50" className="ring-fg" style={{ strokeDashoffset: 314 - 314 * ((d?.completion_pct ?? 0) / 100) }} />
            <text x="60" y="58" textAnchor="middle" className="ring-v">{d?.completion_pct ?? 0}%</text>
            <text x="60" y="76" textAnchor="middle" className="ring-l">BOARD CLEARED</text>
          </svg>
        </section>
        <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", marginTop: 16 }}>
          {!d && Array.from({ length: 5 }).map((_, i) => <div key={i} className="kpi"><div className="skeleton" style={{ height: 30 }} /></div>)}
          {kpis.map(([l, v], i) => <div key={l} className="kpi" data-sr style={{ transitionDelay: `${i * 70}ms` }}><div className="v">{v}</div><div className="l">{l}</div></div>)}
        </div>

        <div className="kicker sec-kick" style={{ marginTop: 40, marginBottom: 12 }}>// CHOOSE YOUR BATTLEFIELD</div>
        <div className="grid grid-2">
          <Link href="/challenges?cat=threat-hunting" className="card card-hover" data-sr style={{ textDecoration: "none", color: "inherit" }}>
            <div className="row"><Radar color="var(--accent)" /><h3 style={{ margin: 0 }}>Threat Hunting</h3></div>
            <ul className="ticks"><li>Logs, flows, DNS, process trees</li><li>Find the IOCs, rebuild the timeline</li></ul>
          </Link>
          <Link href="/challenges?cat=cryptography" className="card card-hover" data-sr style={{ textDecoration: "none", color: "inherit" }}>
            <div className="row"><Lock color="var(--accent)" /><h3 style={{ margin: 0 }}>Cryptography</h3></div>
            <ul className="ticks"><li>Ciphers, encodings, hashes</li><li>Exploit broken constructions</li></ul>
          </Link>
        </div>
        <p style={{ marginTop: 24 }}><Link href="/challenges" className="btn btn-primary">Open the challenge arena</Link></p>
      </main>
      <Footer />
    </>
  );
}

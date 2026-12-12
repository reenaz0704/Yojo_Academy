"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Radar, Lock } from "lucide-react";
import Nav from "@/components/Nav";
import Footer from "@/components/Footer";
import { api, ApiError } from "@/lib/api";

type Dash = { display_name: string; rank: number | null; total_competitors: number; score: number; solved: number; remaining: number; total_challenges: number; completion_pct: number; first_bloods: number; phase: string; };

export default function Dashboard() {
  const router = useRouter();
  const [d, setD] = useState<Dash | null>(null);

  useEffect(() => {
    api.get<Dash>("/dashboard").then(setD).catch((e) => {
      if (e instanceof ApiError && e.status === 401) router.push("/login");
    });
  }, []);

  const kpis = d ? [
    ["Rank", d.rank ? `#${d.rank}` : "—"],
    ["Score", d.score],
    ["Solved", `${d.solved}/${d.total_challenges}`],
    ["First blood", d.first_bloods],
    ["Progress", `${d.completion_pct}%`],
  ] : [];

  return (
    <>
      <Nav />
      <main className="container" style={{ paddingTop: 28, paddingBottom: 40 }}>
        <div className="row-wrap">
          <h2 style={{ margin: 0 }}>{d ? d.display_name : "Dashboard"}</h2>
          {d && <span className="tag cat">{d.phase.replace("_", " ")}</span>}
        </div>
        <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", marginTop: 16 }}>
          {!d && Array.from({ length: 5 }).map((_, i) => <div key={i} className="kpi"><div className="skeleton" style={{ height: 30 }} /></div>)}
          {kpis.map(([l, v]) => <div key={l} className="kpi"><div className="v">{v}</div><div className="l">{l}</div></div>)}
        </div>

        <h3 style={{ marginTop: 32 }}>Enter a category</h3>
        <div className="grid grid-2">
          <Link href="/challenges?cat=threat-hunting" className="card card-hover" style={{ textDecoration: "none", color: "inherit" }}>
            <div className="row"><Radar color="var(--accent)" /><h3 style={{ margin: 0 }}>Threat Hunting</h3></div>
            <p className="hint">Investigate synthetic SOC evidence and extract the indicators.</p>
          </Link>
          <Link href="/challenges?cat=cryptography" className="card card-hover" style={{ textDecoration: "none", color: "inherit" }}>
            <div className="row"><Lock color="var(--accent)" /><h3 style={{ margin: 0 }}>Cryptography</h3></div>
            <p className="hint">Break ciphers, crack bounded hashes, exploit broken crypto.</p>
          </Link>
        </div>
        <p style={{ marginTop: 24 }}><Link href="/challenges" className="btn btn-primary">Open the challenge arena</Link></p>
      </main>
      <Footer />
    </>
  );
}

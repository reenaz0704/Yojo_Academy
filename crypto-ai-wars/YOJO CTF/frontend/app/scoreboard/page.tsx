"use client";
import { useEffect, useRef, useState } from "react";
import { Trophy, Snowflake } from "lucide-react";
import Decrypt from "@/components/Decrypt";
import HashTicker from "@/components/HashTicker";
import Points from "@/components/Points";
import { Trophy as T2, Timer, Droplet as D2 } from "lucide-react";
import Nav from "@/components/Nav";
import Footer from "@/components/Footer";
import YourRank, { type Me } from "@/components/YourRank";
import { api } from "@/lib/api";

type Entry = { rank: number; name: string; total: number; solved: number; threat_solves: number; crypto_solves: number; first_bloods: number; competitor_key: string; };
type Board = { frozen: boolean; phase: string; podium: Entry[]; entries: Entry[] };

export default function Scoreboard() {
  const [b, setB] = useState<Board | null>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [q, setQ] = useState("");
  const [live, setLive] = useState(false);
  const es = useRef<EventSource | null>(null);

  async function load() { try { setB(await api.get<Board>("/scoreboard")); } catch {} }

  useEffect(() => {
    load();
    api.get<Me>("/dashboard").then(setMe).catch(() => {}); // signed out: just the board
    const base = process.env.NEXT_PUBLIC_API_BASE ?? "";
    const src = new EventSource(`${base}/api/events`);
    src.addEventListener("open", () => setLive(true));
    src.addEventListener("error", () => setLive(false));
    // One solve sends two events, and everyone gets them together: wait 1.5 to 3.5 s, then reload once.
    let wait: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => { wait ??= setTimeout(() => { wait = undefined; load(); }, 1500 + Math.random() * 2000); };
    src.addEventListener("scoreboard_dirty", refresh);
    src.addEventListener("solve", refresh);
    es.current = src;
    const poll = setInterval(load, 30000); // safety net if SSE drops
    return () => { src.close(); clearInterval(poll); clearTimeout(wait); };
  }, []);

  const rows = (b?.entries ?? []).filter((e) => e.name.toLowerCase().includes(q.toLowerCase()));

  const mine = b?.entries.find((e) => e.competitor_key === me?.competitor_key);

  return (
    <>
      <Nav />
      <HashTicker />
      <main className="container" style={{ paddingTop: 28, paddingBottom: 40 }}>
        <div className="row-wrap">
          <header className="page-head" style={{ margin: 0 }}><div className="kicker">// HALL OF DOOM</div><h1 className="page-title"><Trophy size={30} color="var(--gold)" style={{ verticalAlign: "-3px" }} /> <Decrypt text="Scoreboard" /></h1></header>
          {b?.frozen && <span className="tag" style={{ color: "var(--accent)", borderColor: "var(--accent)" }}><Snowflake size={13} /> Frozen</span>}
          <span className="tag">{live ? "● Live" : "○ Reconnecting"}</span>
          <div className="spacer" />
          <input className="input" style={{ maxWidth: 240 }} placeholder="Search competitor…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>

        {b && me && <YourRank me={{ ...me, phase: b.phase }} rank={mine?.rank ?? null} of={b.entries.length} score={mine?.total ?? 0} solved={mine?.solved ?? 0} />}

        {b && b.podium.length > 0 && (
          <div className="grid grid-3" style={{ marginTop: 18 }}>
            {b.podium.map((p, i) => (
              <div key={p.competitor_key} className={`card podium podium-${i + 1}`}>
                <div className={`rank rank-${i + 1}`} style={{ fontSize: 22 }}>#{p.rank}</div>
                <strong>{p.name}</strong>
                <div className="mono" style={{ fontSize: 24, fontWeight: 700 }}>{p.total}</div>
                <div className="hint">{p.solved} solved · {p.first_bloods} first blood</div>
              </div>
            ))}
          </div>
        )}

        <div className="card" style={{ marginTop: 18, padding: 0, overflow: "hidden" }}>
          <table className="board">
            <thead><tr><th>#</th><th>Competitor</th><th>Points</th><th>Solved</th><th>Threat</th><th>Crypto</th><th>First blood</th></tr></thead>
            <tbody>
              {!b && Array.from({ length: 6 }).map((_, i) => <tr key={i}><td colSpan={7}><div className="skeleton" /></td></tr>)}
              {b && rows.length === 0 && <tr><td colSpan={7}><div className="empty">No competitors on the board yet.</div></td></tr>}
              {rows.map((e) => (
                <tr key={e.competitor_key} className={`${e.rank <= 3 ? `top top-${e.rank}` : ""}${e === mine ? " mine" : ""}`}>
                  <td className={`rank rank-${e.rank}`}>{e.rank}</td>
                  <td>{e.name}{e === mine && <span className="tag" style={{ marginLeft: 8 }}>You</span>}</td>
                  <td className="mono" style={{ fontWeight: 700 }}>{e.total}</td>
                  <td>{e.solved}</td><td>{e.threat_solves}</td><td>{e.crypto_solves}</td><td>{e.first_bloods}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="kicker sec-kick" data-sr style={{ marginTop: 48 }}>// HOW RANKING WORKS</div>
        <div style={{ height: 14 }} />
        <Points cols={3} items={[
          { icon: <T2 size={20} />, title: "Points first", text: "The highest total score sits on the throne." },
          { icon: <Timer size={20} />, title: "Then speed", text: "On a tie, whoever reached the total first ranks higher." },
          { icon: <D2 size={20} />, title: "First blood", text: "First solver of a challenge earns the blood mark." },
        ]} />
      </main>
      <Footer />
    </>
  );
}

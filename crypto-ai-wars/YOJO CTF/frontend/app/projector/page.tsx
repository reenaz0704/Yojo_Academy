"use client";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";

type Entry = { rank: number; name: string; total: number; solved: number; threat_solves: number; crypto_solves: number; first_bloods: number; competitor_key: string };
type Board = { frozen: boolean; phase: string; podium: Entry[]; entries: Entry[] };
type Status = { phase: string; starts_at: string | null; ends_at: string | null; server_time: string; timezone: string };
type Stats = { total_participants: number; active_participants: number; total_challenges: number; total_solves: number; first_bloods: number; frozen: boolean; phase: string };
type Feed = { id: number; kind: "solve" | "first_blood"; name: string; challenge: string; points?: number };
type Achv = { id: number; kind: "first_blood" | "new_leader"; name: string; challenge?: string };

const PHASE_LABEL: Record<string, string> = {
  upcoming: "Starting soon", registration_open: "Registration open", registration_closed: "Registration closed",
  active: "Live", paused: "Paused", ended: "Completed", results_published: "Results published",
};
const CONFETTI = Array.from({ length: 70 }, (_, i) => ({
  left: `${Math.round((i * 37) % 100)}%`,
  delay: `${((i * 0.13) % 3).toFixed(2)}s`,
  dur: `${(2.6 + (i % 5) * 0.5).toFixed(2)}s`,
  color: ["#FFD44D", "#FF7A2F", "#C4CDD6", "#A66BFF", "#FF7A7A"][i % 5],
  rot: `${(i * 47) % 360}deg`,
}));

function useClock() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id); }, []);
  return now;
}
function fmt(ms: number) {
  if (ms < 0) ms = 0;
  const s = Math.floor(ms / 1000);
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), ss = s % 60;
  const p = (n: number) => String(n).padStart(2, "0");
  return d > 0 ? `${d}d ${p(h)}:${p(m)}:${p(ss)}` : `${p(h)}:${p(m)}:${p(ss)}`;
}

export default function Projector() {
  const [b, setB] = useState<Board | null>(null);
  const [st, setSt] = useState<Status | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [live, setLive] = useState(false);
  const [feed, setFeed] = useState<Feed[]>([]);
  const [moved, setMoved] = useState<Record<string, "up" | "down">>({});
  const [achv, setAchv] = useState<Achv | null>(null);
  const [showFinale, setShowFinale] = useState(false);
  const [fs, setFs] = useState(false);
  const feedId = useRef(0);
  const achvId = useRef(0);
  const achvQ = useRef<Achv[]>([]);
  const prevLeader = useRef<string | null>(null);
  const finaleDismissed = useRef(false);
  const now = useClock();

  function enqueueAchv(a: Omit<Achv, "id">) {
    achvQ.current.push({ ...a, id: ++achvId.current });
    setAchv((cur) => cur ?? achvQ.current.shift() ?? null);
  }
  useEffect(() => {
    if (!achv) return;
    const t = setTimeout(() => setAchv(achvQ.current.shift() ?? null), 4600);
    return () => clearTimeout(t);
  }, [achv]);

  async function load() {
    try {
      const nb = await api.get<Board>("/scoreboard");
      setB((old) => {
        if (old) {
          const prev: Record<string, number> = {};
          old.entries.forEach((e) => (prev[e.competitor_key] = e.rank));
          const mv: Record<string, "up" | "down"> = {};
          nb.entries.forEach((e) => {
            const p = prev[e.competitor_key];
            if (p != null && p !== e.rank) mv[e.competitor_key] = e.rank < p ? "up" : "down";
          });
          if (Object.keys(mv).length) { setMoved(mv); setTimeout(() => setMoved({}), 2200); }
        }
        const leader = nb.entries[0]?.competitor_key ?? null;
        if (leader && prevLeader.current && leader !== prevLeader.current) {
          enqueueAchv({ kind: "new_leader", name: nb.entries[0].name });
        }
        prevLeader.current = leader;
        return nb;
      });
    } catch {}
    try { setStats(await api.get<Stats>("/competition/stats")); } catch {}
  }

  useEffect(() => {
    load();
    api.get<Status>("/competition/status").then(setSt).catch(() => {});
    const base = process.env.NEXT_PUBLIC_API_BASE ?? "";
    let src: EventSource | null = null;
    let wait: ReturnType<typeof setTimeout> | undefined; // the server rebuilds the board once per second
    const refresh = () => { wait ??= setTimeout(() => { wait = undefined; load(); }, 1200); };
    const connect = () => {
      src = new EventSource(`${base}/api/events`);
      src.addEventListener("open", () => setLive(true));
      src.addEventListener("error", () => setLive(false));
      src.addEventListener("scoreboard_dirty", refresh);
      src.addEventListener("solve", (ev: MessageEvent) => {
        try { const d = JSON.parse(ev.data); const item: Feed = { id: ++feedId.current, kind: "solve", name: d.name, challenge: d.challenge, points: d.points }; setFeed((f) => [item, ...f].slice(0, 7)); } catch {}
        refresh();
      });
      src.addEventListener("first_blood", (ev: MessageEvent) => {
        try { const d = JSON.parse(ev.data); const item: Feed = { id: ++feedId.current, kind: "first_blood", name: d.name, challenge: d.challenge }; setFeed((f) => [item, ...f].slice(0, 7)); enqueueAchv({ kind: "first_blood", name: d.name, challenge: d.challenge }); } catch {}
      });
    };
    connect();
    const poll = setInterval(load, 10000);
    const watchdog = setInterval(() => { if (src && src.readyState === 2) { src.close(); connect(); } }, 15000);
    const onFs = () => setFs(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", onFs);
    return () => { src?.close(); clearTimeout(wait); clearInterval(poll); clearInterval(watchdog); document.removeEventListener("fullscreenchange", onFs); };
  }, []);

  // Countdown target
  const starts = st?.starts_at ? new Date(st.starts_at).getTime() : null;
  const ends = st?.ends_at ? new Date(st.ends_at).getTime() : null;
  const phase = stats?.phase ?? st?.phase ?? "upcoming";
  let cdLabel = "", cdValue = "";
  if (phase === "active" || phase === "paused") { cdLabel = "Ends in"; cdValue = ends ? fmt(ends - now) : "—"; }
  else if (phase === "ended" || phase === "results_published") { cdLabel = "Status"; cdValue = "Completed"; }
  else { cdLabel = "Starts in"; cdValue = starts ? fmt(starts - now) : "—"; }

  let progress = 0;
  if (starts && ends && ends > starts) progress = Math.max(0, Math.min(1, (now - starts) / (ends - starts)));

  const podium = b?.podium ?? [];
  const rest = (b?.entries ?? []).slice(3);

  // Auto-show finale when the competition is over and there are winners.
  const over = phase === "ended" || phase === "results_published";
  useEffect(() => {
    if (over && podium.length > 0 && !finaleDismissed.current) setShowFinale(true);
  }, [over, podium.length]);

  function toggleFs() {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.();
    else document.exitFullscreen?.();
  }

  // Auto-scroll the overflowing list
  const listRef = useRef<HTMLDivElement | null>(null);
  const innerRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const wrap = listRef.current, inner = innerRef.current;
    if (!wrap || !inner) return;
    const overflow = inner.scrollHeight - wrap.clientHeight;
    if (overflow > 12 && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const dur = Math.max(14, Math.round(overflow / 24));
      inner.style.setProperty("--shift", `-${overflow}px`);
      inner.style.animation = `projScroll ${dur}s ease-in-out infinite alternate`;
    } else { inner.style.animation = ""; }
  }, [b, rest.length]);

  const medal = ["gold", "silver", "bronze"];

  return (
    <div className="proj">
      <button className="proj-fs" onClick={toggleFs} title="Toggle fullscreen">{fs ? "Exit full screen" : "⤢ Full screen"}</button>

      <header className="proj-top">
        <img className="proj-logo" src="/brand/yojo.png" alt="Yojo Solutions" />
        <div className="proj-title">
          <div className="proj-kicker">Yojo Solutions <span>×</span> Vignan</div>
          <h1>CRYPTO <b>AI</b> WARS</h1>
          <div className="proj-phase">
            <span className={`proj-dot ${live ? "on" : ""}`} />
            {PHASE_LABEL[phase] ?? phase}{b?.frozen && <span className="proj-frozen">Frozen</span>}
          </div>
        </div>
        <img className="proj-logo" src="/brand/vignan.png" alt="Vignan" />
      </header>

      <section className="proj-stats">
        <div className="proj-stat proj-cd"><span>{cdLabel}</span><strong>{cdValue}</strong></div>
        <div className="proj-stat"><span>Participants</span><strong>{stats?.total_participants ?? "—"}</strong></div>
        <div className="proj-stat"><span>On the board</span><strong>{stats?.active_participants ?? "—"}</strong></div>
        <div className="proj-stat"><span>Challenges solved</span><strong>{stats?.total_solves ?? "—"}</strong></div>
        <div className="proj-stat"><span>Challenges</span><strong>{stats?.total_challenges ?? "—"}</strong></div>
      </section>
      <div className="proj-progress" aria-hidden="true"><span style={{ width: `${Math.round(progress * 100)}%` }} /></div>

      <section className="proj-podium">
        {[1, 0, 2].map((slot) => {
          const p = podium[slot];
          if (!p) return <div key={slot} className="proj-pod empty" />;
          return (
            <div key={p.competitor_key} className={`proj-pod ${medal[slot]}`} data-place={slot + 1}>
              <div className="proj-rank">#{p.rank}</div>
              <div className="proj-name">{p.name}</div>
              <div className="proj-points">{p.total}</div>
              <div className="proj-meta">{p.solved} solved · {p.first_bloods} FB</div>
            </div>
          );
        })}
      </section>

      <section className="proj-board" ref={listRef}>
        <div className="proj-board-inner" ref={innerRef}>
          {rest.length === 0 && <div className="proj-none">Waiting for the first solves…</div>}
          {rest.map((e) => (
            <div key={e.competitor_key} className={`proj-row ${moved[e.competitor_key] ?? ""}`}>
              <span className="proj-r">{e.rank}</span>
              <span className="proj-n">{e.name}</span>
              <span className="proj-s">{e.solved}</span>
              <span className="proj-fb">{e.first_bloods}</span>
              <span className="proj-p">{e.total}</span>
            </div>
          ))}
        </div>
      </section>

      {feed.length > 0 && (
        <footer className="proj-feed">
          {feed.map((f) => (
            <span key={f.id} className={`proj-chip ${f.kind}`}>
              {f.kind === "first_blood" ? "First blood · " : ""}<b>{f.name}</b> {f.kind === "first_blood" ? "took" : "solved"} {f.challenge}{f.points ? ` +${f.points}` : ""}
            </span>
          ))}
        </footer>
      )}

      {/* Live achievement overlay */}
      {achv && (
        <div className={`proj-achv ${achv.kind}`} key={achv.id}>
          <div className="proj-achv-card">
            <div className="proj-achv-kind">{achv.kind === "first_blood" ? "First Blood" : "New Leader"}</div>
            <div className="proj-achv-name">{achv.name}</div>
            {achv.challenge && <div className="proj-achv-sub">{achv.challenge}</div>}
          </div>
        </div>
      )}

      {/* Competition finale */}
      {showFinale && podium.length > 0 && (
        <div className="proj-finale">
          <div className="proj-confetti" aria-hidden="true">
            {CONFETTI.map((c, i) => (
              <span key={i} style={{ left: c.left, background: c.color, animationDelay: c.delay, animationDuration: c.dur, ["--rot" as any]: c.rot }} />
            ))}
          </div>
          <div className="proj-finale-inner">
            <div className="proj-finale-title">Champions</div>
            <div className="proj-finale-sub">Yojo Solutions × Vignan — Crypto AI Wars</div>
            <div className="proj-stage">
              {[1, 0, 2].map((slot) => {
                const p = podium[slot];
                if (!p) return <div key={slot} className={`proj-plinth ${medal[slot]} empty`} />;
                return (
                  <div key={p.competitor_key} className={`proj-plinth ${medal[slot]}`}>
                    <div className="proj-plinth-name">{p.name}</div>
                    <div className="proj-plinth-pts">{p.total}</div>
                    <div className="proj-plinth-bar"><span>{slot === 0 ? "1" : slot === 1 ? "2" : "3"}</span></div>
                  </div>
                );
              })}
            </div>
            <button className="proj-finale-close" onClick={() => { setShowFinale(false); finaleDismissed.current = true; }}>Show leaderboard</button>
          </div>
        </div>
      )}
    </div>
  );
}

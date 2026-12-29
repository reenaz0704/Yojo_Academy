"use client";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { CheckCircle2, Radar, Lock } from "lucide-react";
import Decrypt from "@/components/Decrypt";
import HashTicker from "@/components/HashTicker";
import EndCtf from "@/components/EndCtf";
import LockedNotice from "@/components/LockedNotice";
import Points from "@/components/Points";
import { Download, Flag, Lightbulb } from "lucide-react";
import Nav from "@/components/Nav";
import Footer from "@/components/Footer";
import { api, ApiError } from "@/lib/api";

type Ch = { code: string; name: string; category: string; category_name: string; difficulty: string; points: number; short_description: string; solve_count: number; solved: boolean; closed: boolean; first_blood: boolean; step: number; locked: boolean; };

const DIFF_ORDER: Record<string, number> = { easy: 0, medium: 1, hard: 2, extreme: 3 };

// Clean a card preview: drop markdown markers and collapse whitespace. The
// server sends a hard 180-char cut, so CSS line-clamp adds the ellipsis.
function preview(s: string): string {
  return (s || "")
    .replace(/\*\*(.*?)\*\*/g, "$1")
    .replace(/[*_`#>]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

// Missions open one at a time: a locked one explains why instead of opening (the server refuses it too).
function ChallengeCard({ c, i, onLocked, children }: { c: Ch; i: number; onLocked: (step: number) => void; children: React.ReactNode }) {
  const style = { color: "inherit", textDecoration: "none", ["--i" as any]: Math.min(i, 8) };
  if (c.locked) return (
    <div className="card reveal chal" data-diff={c.difficulty} data-locked="1" style={style}
      role="button" tabIndex={0} aria-haspopup="dialog" aria-label={`Mission ${c.step}${c.difficulty ? `, ${c.name}` : ""}: locked. Show why`}
      onClick={() => onLocked(c.step)}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onLocked(c.step); } }}>{children}</div>
  );
  return <Link href={`/challenges/${c.code}`} className="card card-hover reveal chal" data-diff={c.difficulty} data-solved={c.solved ? "1" : undefined} style={style}>{children}</Link>;
}

function ArenaInner() {
  const router = useRouter();
  const params = useSearchParams();
  const [list, setList] = useState<Ch[] | null>(null);
  const [stats, setStats] = useState<{ score: number; solved: number; total_challenges: number; rank: number | null; total_competitors: number } | null>(null);
  const [started, setStarted] = useState(true);
  const [organiser, setOrganiser] = useState(false);
  const [cat, setCat] = useState(params.get("cat") ?? "all");
  const [diff, setDiff] = useState("all");
  const [status, setStatus] = useState("all");
  const [sort, setSort] = useState("points");
  const [q, setQ] = useState("");
  const [lockedStep, setLockedStep] = useState<number | null>(null);

  const load = useCallback(() => {
    api.get<{ challenges: Ch[]; started: boolean; preview?: boolean }>("/challenges").then((d) => { setStarted(d.started); setOrganiser(!!d.preview); setList(d.challenges); }).catch((e) => {
      if (e instanceof ApiError && e.status === 401) router.push("/login");
    });
    api.get<{ score: number; solved: number; total_challenges: number; rank: number | null; total_competitors: number }>("/dashboard")
      .then(setStats).catch(() => { /* score panel is non-critical */ });
  }, [router]);
  useEffect(() => { load(); }, [load]);

  // Ask the server again, so a page left open since before the start never shows an old reason.
  const showLocked = (step: number) => { setLockedStep(step); load(); };

  const shown = useMemo(() => {
    if (!started) return list ?? [];
    let xs = (list ?? []).filter((c) =>
      (cat === "all" || c.category === cat) &&
      (diff === "all" || c.difficulty === diff) &&
      (status === "all" || (status === "solved" ? c.solved : !c.solved)) &&
      (c.name.toLowerCase().includes(q.toLowerCase()) || c.code.toLowerCase().includes(q.toLowerCase())));
    xs = [...xs].sort((a, b) =>
      sort === "points" ? a.points - b.points :
      sort === "solves" ? b.solve_count - a.solve_count :
      DIFF_ORDER[a.difficulty] - DIFF_ORDER[b.difficulty]);
    return xs;
  }, [list, started, cat, diff, status, sort, q]);

  return (
    <>
      <Nav />
      <HashTicker />
      <main className="container" style={{ paddingTop: 28, paddingBottom: 40 }}>
        <header className="page-head" style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 16, flexWrap: "wrap" }}>
          <div><div className="kicker">// THE ARENA</div><h1 className="page-title"><Decrypt text="Challenge Arena" /></h1></div>
          <div className="card" style={{ display: "flex", gap: 22, alignItems: "center", padding: "12px 18px", whiteSpace: "nowrap" }}>
            <div style={{ textAlign: "center" }}>
              <div className="mono" style={{ fontSize: 26, fontWeight: 800, lineHeight: 1 }}>{stats ? stats.score : "—"}</div>
              <div className="hint" style={{ fontSize: 11, letterSpacing: ".06em" }}>SCORE</div>
            </div>
            <div style={{ width: 1, alignSelf: "stretch", background: "var(--line)" }} />
            <div style={{ textAlign: "center" }}>
              <div className="mono" style={{ fontSize: 18, fontWeight: 700, lineHeight: 1.2 }}>{stats ? `${stats.solved}/${stats.total_challenges}` : "—"}</div>
              <div className="hint" style={{ fontSize: 11, letterSpacing: ".06em" }}>SOLVED</div>
            </div>
            <div style={{ width: 1, alignSelf: "stretch", background: "var(--line)" }} />
            <div style={{ textAlign: "center" }}>
              <div className="mono" style={{ fontSize: 18, fontWeight: 700, lineHeight: 1.2 }}>{stats && stats.rank ? `#${stats.rank}` : "—"}</div>
              <div className="hint" style={{ fontSize: 11, letterSpacing: ".06em" }}>RANK</div>
            </div>
          </div>
        </header>
        <div className="tiers" data-sr>
          {[["easy","Easy","3 labs"],["medium","Medium","10 labs"],["hard","Hard","1 lab"]].map(([k,l,p]) => (
            <span key={k} className={`tier tier-${k}`}><i />{l}<b>{p}</b></span>))}
        </div>
        <Points cols={3} items={[
          { icon: <Download size={20} />, title: "Grab the evidence", text: "Each mission ships its files. Check the SHA-256 first." },
          { icon: <Flag size={20} />, title: "Submit CAW{...}", text: "Exact match, checked on the server in an instant." },
          { icon: <Lightbulb size={20} />, title: "Hints if stuck", text: "They cost points once, so spend them wisely." },
        ]} />
        <div style={{ height: 22 }} />
        {!started && <p className="chal-veil-note"><Lock size={18} /> The challenges are hidden until the competition starts.</p>}
        {organiser && <p className="chal-veil-note"><Lock size={18} /> Organiser view: only your account sees every challenge. Do not show this screen to participants.</p>}
        {started && <div className="row-wrap" style={{ marginBottom: 18 }}>
          <input className="input" style={{ maxWidth: 220 }} placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} />
          <select className="input" style={{ maxWidth: 170 }} value={cat} onChange={(e) => setCat(e.target.value)}>
            <option value="all">All categories</option><option value="threat-hunting">Threat Hunting</option><option value="cryptography">Cryptography</option>
          </select>
          <select className="input" style={{ maxWidth: 150 }} value={diff} onChange={(e) => setDiff(e.target.value)}>
            <option value="all">All difficulty</option><option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option><option value="extreme">Extreme</option>
          </select>
          <select className="input" style={{ maxWidth: 150 }} value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="all">All</option><option value="unsolved">Unsolved</option><option value="solved">Solved</option>
          </select>
          <select className="input" style={{ maxWidth: 170 }} value={sort} onChange={(e) => setSort(e.target.value)}>
            <option value="points">Sort: Points</option><option value="difficulty">Sort: Difficulty</option><option value="solves">Sort: Solve count</option>
          </select>
        </div>}

        <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fill,minmax(300px,1fr))" }}>
          {!list && Array.from({ length: 6 }).map((_, i) => <div key={i} className="card"><div className="skeleton" style={{ height: 80 }} /></div>)}
          {list && shown.length === 0 && <div className="empty">No challenges match your filters.</div>}
          {!started && shown.map((c, i) => (
            <ChallengeCard key={c.code} c={c} i={i} onLocked={showLocked}>
              {/* Filler only: the server does not send the real details before the start. */}
              <div className="chal-veil" aria-hidden="true">
                <div className="row-wrap" style={{ gap: 8 }}><span className="tag">XX-000</span><span className="tag">xxxxxx</span><div className="spacer" /><span className="chal-pts">000<small>PTS</small></span></div>
                <h3 style={{ margin: "10px 0 4px" }}>Xxxxxxx xx xxxxxx</h3>
                <p className="hint card-excerpt">Xxxx xxx xxxxxxxx xxx xxxxxx xx xxx xxxxxx xxxx xxxxxx xxx xxxxx xxxx.</p>
              </div>
              <span className="chal-veil-label"><Lock size={20} /> Mission {c.step}</span>
            </ChallengeCard>
          ))}
          {started && shown.map((c, i) => (
            <ChallengeCard key={c.code} c={c} i={i} onLocked={showLocked}>
              <div className="row-wrap" style={{ gap: 8 }}>
                <span className="tag cat">{c.category === "threat-hunting" ? <Radar size={13} /> : <Lock size={13} />}{c.code}</span>
                <span className={`tag ${c.difficulty}`}>{c.difficulty}</span>
                <div className="spacer" />
                <span className="chal-pts">{c.points}<small>PTS</small></span>
              </div>
              <h3 style={{ margin: "10px 0 4px" }}>{c.name}</h3>
              <p className="hint card-excerpt">{c.locked ? `Locked. Submit an answer for mission ${c.step - 1} to open this one.` : preview(c.short_description)}</p>
              <div className="row-wrap" style={{ gap: 8, marginTop: 6 }}>
                {c.locked && <span className="tag"><Lock size={13} /> Locked</span>}
                {c.solved && <span className="tag solved"><CheckCircle2 size={13} /> Solved</span>}
                {c.closed && !c.solved && <span className="tag" style={{ color: "var(--error)", borderColor: "var(--error)" }}><Lock size={13} /> Closed · 0 pts</span>}
                <div className="spacer" />
                <span className="hint">{c.solve_count} solves</span>
              </div>
            </ChallengeCard>
          ))}
        </div>
        {started && <EndCtf />}
        {lockedStep !== null && <LockedNotice step={lockedStep} list={list ?? []} started={started} onClose={() => setLockedStep(null)} />}
      </main>
      <Footer />
    </>
  );
}

export default function Arena() {
  return (
    <Suspense fallback={<><Nav /><main className="container" style={{ paddingTop: 28 }}><div className="skeleton" style={{ height: 200 }} /></main><Footer /></>}>
      <ArenaInner />
    </Suspense>
  );
}

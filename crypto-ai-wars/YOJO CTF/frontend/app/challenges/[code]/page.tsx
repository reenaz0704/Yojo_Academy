"use client";
import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Download, Flag, Lightbulb, CheckCircle2, Lock } from "lucide-react";
import Nav from "@/components/Nav";
import Footer from "@/components/Footer";
import { api, ApiError } from "@/lib/api";

type Attachment = { id: number; filename: string; size_bytes: number; sha256: string };
type Hint = { id: number; order: number; cost: number; unlocked: boolean; body: string | null };
type Detail = {
  code: string; name: string; category: string; category_name: string; secondary_category: string | null;
  difficulty: string; points: number; description: string; objective: string; workspace: string;
  flag_format: string; solve_count: number; solved: boolean; attachments: Attachment[]; hints: Hint[];
  hints_enabled: boolean; notes: string; submissions_open: boolean;
};

function fmtSize(n: number) { return n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1048576).toFixed(1)} MB`; }

// Render **bold** spans from briefing/objective text. Plain-text only — React
// escapes every segment, so this cannot inject markup.
function renderInline(text: string) {
  return text.split(/(\*\*[^*]+\*\*)/g).map((seg, i) =>
    /^\*\*[^*]+\*\*$/.test(seg) ? <strong key={i}>{seg.slice(2, -2)}</strong> : <span key={i}>{seg}</span>
  );
}

export default function ChallengePage() {
  const { code } = useParams<{ code: string }>();
  const router = useRouter();
  const [d, setD] = useState<Detail | null>(null);
  const [flag, setFlag] = useState("");
  const [msg, setMsg] = useState<{ t: string; ok: boolean } | null>(null);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [blocked, setBlocked] = useState("");
  const [fx, setFx] = useState<{ kind: "correct" | "wrong"; key: number } | null>(null);

  async function load() {
    try { const det = await api.get<Detail>(`/challenges/${code}`); setD(det); setNotes(det.notes); }
    catch (e) { if (e instanceof ApiError && e.status === 401) router.push("/login"); else setBlocked(e instanceof ApiError ? e.message : "Could not load this challenge."); }
  }
  useEffect(() => { load(); }, [code]);

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setMsg(null);
    try {
      const r = await api.post<{ result: string; message: string }>("/flags/submit", { challenge_code: code, flag });
      const ok = r.result === "correct";
      setMsg({ t: r.message, ok });
      setFx({ kind: ok ? "correct" : "wrong", key: Date.now() });
      if (ok) { setFlag(""); load(); }
    } catch (e) { setMsg({ t: e instanceof ApiError ? e.message : "Submission failed.", ok: false }); setFx({ kind: "wrong", key: Date.now() }); }
    finally { setBusy(false); }
  }

  async function unlockHint(id: number) {
    if (!confirm("Unlock this hint? Its point cost will be deducted from your score.")) return;
    try { await api.post(`/hints/unlock`, { hint_id: id }); load(); }
    catch (e) { setMsg({ t: e instanceof ApiError ? e.message : "Could not unlock hint.", ok: false }); }
  }

  async function saveNotes() {
    try { await api.post("/challenges/notes", { challenge_code: code, body: notes }); setMsg({ t: "Notes saved.", ok: true }); }
    catch (e) { setMsg({ t: e instanceof ApiError ? e.message : "Could not save notes.", ok: false }); }
  }

  if (!d && blocked) return (<><Nav /><main className="container" style={{ paddingTop: 28 }}><div className="card pad-lg empty"><Lock size={28} /><p>{blocked}</p><Link href="/challenges" className="btn">Back to challenges</Link></div></main><Footer /></>);
  if (!d) return (<><Nav /><main className="container" style={{ paddingTop: 28 }}><div className="skeleton" style={{ height: 240 }} /></main><Footer /></>);

  const base = process.env.NEXT_PUBLIC_API_BASE ?? "";

  return (
    <>
      <Nav />
      <main className="container" style={{ paddingTop: 20, paddingBottom: 40 }}>
        <Link href="/challenges" className="btn btn-ghost"><ArrowLeft size={16} /> Back to challenges</Link>
        <div className="row-wrap" style={{ marginTop: 14 }}>
          <span className="tag cat">{d.code}</span>
          <span className={`tag ${d.difficulty}`}>{d.difficulty}</span>
          <span className="tag">{d.category_name}{d.secondary_category ? " + Threat" : ""}</span>
          <span className="mono" style={{ fontWeight: 700 }}>{d.points} pts</span>
          <div className="spacer" />
          <span className="hint">{d.solve_count} solves</span>
          {d.solved && <span className="tag solved"><CheckCircle2 size={14} /> Solved</span>}
        </div>
        <h1 style={{ fontFamily: "var(--font-display)", marginTop: 10 }}>{d.name}</h1>

        <div className="grid" style={{ gridTemplateColumns: "2fr 1fr", alignItems: "start" }}>
          <div className="stack">
            <div className="card">
              <h3>Mission briefing</h3>
              <p style={{ whiteSpace: "pre-wrap" }}>{renderInline(d.description)}</p>
              <h3 style={{ marginTop: 16 }}>Objective</h3>
              <p style={{ whiteSpace: "pre-wrap" }}>{renderInline(d.objective)}</p>
            </div>

            {d.attachments.length > 0 && (
              <div className="card">
                <h3>Evidence</h3>
                {d.attachments.map((a) => (
                  <div key={a.id} className="row-wrap" style={{ borderTop: "1px solid var(--line)", padding: "10px 0" }}>
                    <div><strong className="mono">{a.filename}</strong><div className="hint">{fmtSize(a.size_bytes)} · sha256 {a.sha256.slice(0, 16)}…</div></div>
                    <div className="spacer" />
                    <a className="btn" href={`${base}/api/challenges/${d.code}/evidence/${a.id}`}><Download size={15} /> Download</a>
                  </div>
                ))}
                <p className="hint" style={{ marginTop: 8 }}>Verify integrity with the listed SHA-256 before analysis.</p>
              </div>
            )}

            <div className="card">
              <h3><Flag size={18} style={{ verticalAlign: "-3px" }} /> Submit flag</h3>
              <p className="hint">Expected format: <code>{d.flag_format}</code></p>
              {!d.submissions_open && <p className="err">Submissions are closed right now.</p>}
              <div key={fx?.key} className={fx?.kind === "wrong" ? "flag-wrong" : undefined}>
                <form onSubmit={submit} className="row" style={{ gap: 8, marginTop: 8 }}>
                  <input className="input mono" placeholder="CAW{...}" value={flag} onChange={(e) => setFlag(e.target.value)} disabled={d.solved || !d.submissions_open} required />
                  <button className="btn btn-primary" disabled={busy || d.solved || !d.submissions_open}>{d.solved ? "Solved" : busy ? "Checking…" : "Submit"}</button>
                </form>
              </div>
              {msg && <p className={`${msg.ok ? "ok" : "err"}${fx?.kind === "correct" && msg.ok ? " flag-correct" : ""}`} style={{ marginTop: 10, display: "inline-block" }}>{msg.ok ? "✔ " : ""}{msg.t}</p>}
            </div>
          </div>

          <div className="stack">
            {d.hints_enabled && d.hints.length > 0 && (
              <div className="card">
                <h3><Lightbulb size={17} style={{ verticalAlign: "-3px" }} /> Hints</h3>
                {d.hints.map((h) => (
                  <div key={h.id} style={{ borderTop: "1px solid var(--line)", padding: "10px 0" }}>
                    {h.unlocked ? <p style={{ margin: 0 }}>{h.body}</p> :
                      <button className="btn btn-ghost" onClick={() => unlockHint(h.id)}>Unlock hint #{h.order} (−{h.cost} pts)</button>}
                  </div>
                ))}
              </div>
            )}
            <div className="card">
              <h3>Private notes</h3>
              <textarea className="input mono" style={{ minHeight: 160, resize: "vertical" }} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Your investigation scratchpad (saved to your account)…" />
              <button className="btn" style={{ marginTop: 8 }} onClick={saveNotes}>Save notes</button>
            </div>
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}

"use client";
import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Download, Flag, Lightbulb, CheckCircle2, Lock, Mail, ShieldAlert, AlertTriangle, XCircle, Link2, Copy } from "lucide-react";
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
  single_attempt: boolean; max_attempts: number | null; attempts_left: number | null; attempts_used: number;
  forfeited: boolean; closed: boolean;
};

type InboxEmail = {
  id: string; from_name: string; from_addr: string; to: string; subject: string; date: string;
  spf: string; dkim: string; dmarc: string; body: string; headers: string;
};

function fmtSize(n: number) { return n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1048576).toFixed(1)} MB`; }

// Render **bold** spans from briefing/objective text. Plain-text only — React
// escapes every segment, so this cannot inject markup.
function renderInline(text: string) {
  return text.split(/(\*\*[^*]+\*\*)/g).map((seg, i) =>
    /^\*\*[^*]+\*\*$/.test(seg) ? <strong key={i}>{seg.slice(2, -2)}</strong> : <span key={i}>{seg}</span>
  );
}

function authBadge(label: string, v: string) {
  const bad = v === "fail" || v === "softfail";
  const none = v === "none";
  const color = bad ? "var(--bad, #ff5d5d)" : none ? "var(--warn, #e0a030)" : "var(--ok, #35c26b)";
  return <span className="mono" style={{ fontSize: 11, color, border: `1px solid ${color}`, borderRadius: 4, padding: "1px 5px" }}>{label}={v}</span>;
}

// In-page email client for phishing-triage labs. Reads an inbox.json evidence
// file and renders the mailbox; the originating IP lives in each message's raw
// headers, so players must open the headers to analyse them.
function EmailInbox({ code }: { code: string }) {
  const [emails, setEmails] = useState<InboxEmail[] | null>(null);
  const [err, setErr] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [showHeaders, setShowHeaders] = useState(false);
  const base = process.env.NEXT_PUBLIC_API_BASE ?? "";

  useEffect(() => {
    (async () => {
      try {
        const list = await api.get<Detail>(`/challenges/${code}`);
        const att = list.attachments.find((a) => a.filename === "inbox.json");
        if (!att) { setErr("Inbox evidence is unavailable."); return; }
        const res = await fetch(`${base}/api/challenges/${code}/evidence/${att.id}`, { credentials: "include" });
        if (!res.ok) { setErr("Could not load the inbox."); return; }
        const data = await res.json();
        setEmails(data.emails || []);
      } catch { setErr("Could not load the inbox."); }
    })();
  }, [code]);

  if (err) return <div className="card"><h3><Mail size={18} style={{ verticalAlign: "-3px" }} /> Inbox</h3><p className="err">{err}</p></div>;
  if (!emails) return <div className="card"><div className="skeleton" style={{ height: 180 }} /></div>;

  const open = emails.find((e) => e.id === openId) || null;

  return (
    <div className="card">
      <h3><Mail size={18} style={{ verticalAlign: "-3px" }} /> Inbox — {emails.length} messages</h3>
      <p className="hint">Review every message. One is a phishing attempt. Open its <strong>full headers</strong> to find the true originating IP address.</p>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "flex-start", marginTop: 10 }}>
        <div className="stack" style={{ gap: 6, flex: "1 1 210px", minWidth: 0 }}>
          {emails.map((e) => (
            <button
              key={e.id}
              onClick={() => { setOpenId(e.id); setShowHeaders(false); }}
              className="card"
              style={{
                textAlign: "left", cursor: "pointer", padding: "10px 12px",
                borderColor: openId === e.id ? "var(--accent, #6ea8fe)" : "var(--line)",
                background: openId === e.id ? "var(--surface-2, rgba(110,168,254,.08))" : undefined,
              }}
            >
              <div style={{ fontWeight: 700, fontSize: 13 }}>{e.from_name}</div>
              <div className="hint mono" style={{ fontSize: 11 }}>{e.from_addr}</div>
              <div style={{ fontSize: 13, marginTop: 3 }}>{e.subject}</div>
              <div className="hint" style={{ fontSize: 11, marginTop: 2 }}>{e.date}</div>
            </button>
          ))}
        </div>
        <div className="card" style={{ minHeight: 220, flex: "2 1 300px", minWidth: 0 }}>
          {!open ? <p className="hint">Select a message to read it.</p> : (
            <>
              <div style={{ fontWeight: 700, fontSize: 15 }}>{open.subject}</div>
              <div className="hint mono" style={{ fontSize: 12, marginTop: 4 }}>
                From: {open.from_name} &lt;{open.from_addr}&gt;<br />To: {open.to}<br />Date: {open.date}
              </div>
              <div className="row-wrap" style={{ gap: 6, margin: "8px 0" }}>
                {authBadge("SPF", open.spf)}{authBadge("DKIM", open.dkim)}{authBadge("DMARC", open.dmarc)}
              </div>
              <p style={{ whiteSpace: "pre-wrap", borderTop: "1px solid var(--line)", paddingTop: 10 }}>{open.body}</p>
              <button className="btn btn-ghost" style={{ marginTop: 8 }} onClick={() => setShowHeaders((s) => !s)}>
                {showHeaders ? "Hide full headers" : "Show full headers"}
              </button>
              {showHeaders && (
                <pre className="mono" style={{ whiteSpace: "pre-wrap", fontSize: 11, background: "var(--surface-2, rgba(0,0,0,.25))", padding: 10, borderRadius: 6, marginTop: 8, overflowX: "auto" }}>{open.headers}</pre>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

type TriageUrl = { option: number; label: string; url: string };

// URL reputation triage panel. Reads urls.json evidence and lists each candidate
// link with one-click lookups in reputation services. Links are shown as text,
// never as clickable anchors, so a player never accidentally visits one.
function LinkTriage({ code }: { code: string }) {
  const [urls, setUrls] = useState<TriageUrl[] | null>(null);
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState<number | null>(null);
  const base = process.env.NEXT_PUBLIC_API_BASE ?? "";

  useEffect(() => {
    (async () => {
      try {
        const det = await api.get<Detail>(`/challenges/${code}`);
        const att = det.attachments.find((a) => a.filename === "urls.json");
        if (!att) { setErr("Link list is unavailable."); return; }
        const res = await fetch(`${base}/api/challenges/${code}/evidence/${att.id}`, { credentials: "include" });
        if (!res.ok) { setErr("Could not load the links."); return; }
        const data = await res.json();
        setUrls(data.urls || []);
      } catch { setErr("Could not load the links."); }
    })();
  }, [code]);

  function copy(u: TriageUrl) {
    navigator.clipboard?.writeText(u.url).then(() => { setCopied(u.option); setTimeout(() => setCopied(null), 1200); }).catch(() => {});
  }

  if (err) return <div className="card"><h3><Link2 size={18} style={{ verticalAlign: "-3px" }} /> Link triage</h3><p className="err">{err}</p></div>;
  if (!urls) return <div className="card"><div className="skeleton" style={{ height: 180 }} /></div>;

  return (
    <div className="card">
      <h3><Link2 size={18} style={{ verticalAlign: "-3px" }} /> Link triage — {urls.length} candidate links</h3>
      <p className="hint">Exactly one link is a malicious look-alike. Inspect each one carefully — compare the real domain with the brand it claims to be — then submit the malicious option number below. Links are shown as text — do not visit them directly.</p>
      <div className="stack" style={{ gap: 8, marginTop: 10 }}>
        {urls.map((u) => (
          <div key={u.option} className="card" style={{ padding: "10px 12px" }}>
            <div className="row-wrap" style={{ gap: 8, alignItems: "center" }}>
              <span className="tag cat">option_{u.option}</span>
              <code className="mono" style={{ wordBreak: "break-all", fontSize: 13 }}>{u.url}</code>
              <div className="spacer" />
              <button className="btn btn-ghost" onClick={() => copy(u)}><Copy size={14} /> {copied === u.option ? "Copied" : "Copy"}</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function ChallengePage() {
  const { code } = useParams<{ code: string }>();
  const router = useRouter();
  const [d, setD] = useState<Detail | null>(null);
  const [flag, setFlag] = useState("");
  const [msg, setMsg] = useState<{ t: string; ok: boolean } | null>(null);
  const [last, setLast] = useState(false);
  const [next, setNext] = useState<{ code: string; name: string } | null>(null);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [blocked, setBlocked] = useState("");
  const [fx, setFx] = useState<{ kind: "correct" | "wrong"; key: number } | null>(null);

  async function load() {
    try { const det = await api.get<Detail>(`/challenges/${code}`); setD(det); setNotes(det.notes); }
    catch (e) { if (e instanceof ApiError && e.status === 401) router.push("/login"); else setBlocked(e instanceof ApiError ? e.message : "Could not load this challenge."); }
  }
  useEffect(() => { setMsg(null); setNext(null); setLast(false); setFlag(""); load(); }, [code]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    // Single-attempt labs are final: make the player confirm before the one guess.
    if (d?.single_attempt && !d.closed && !confirm("This lab allows only ONE attempt. A wrong answer closes it with 0 points. Submit this answer?")) return;
    setBusy(true); setMsg(null);
    try {
      const r = await api.post<{ result: string; message: string; next?: { code: string; name: string } | null }>("/flags/submit", { challenge_code: code, flag });
      const ok = r.result === "correct";
      // A forfeit/closed result is not a win, but the lab is now done — reload to lock it.
      const terminal = ok || r.result === "forfeited" || r.result === "closed";
      setMsg({ t: r.message, ok }); if (r.next) setNext(r.next);
      setLast(!r.next && ["correct", "forfeited"].includes(r.result));
      setFx({ kind: ok ? "correct" : "wrong", key: Date.now() });
      if (terminal) { setFlag(""); load(); }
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

        <div className="grid lab-cols">
          <div className="stack">
            <div className="card">
              <h3>Mission briefing</h3>
              <p style={{ whiteSpace: "pre-wrap" }}>{renderInline(d.description)}</p>
              <h3 style={{ marginTop: 16 }}>Objective</h3>
              <p style={{ whiteSpace: "pre-wrap" }}>{renderInline(d.objective)}</p>
            </div>

            {d.workspace === "phish-inbox" && <EmailInbox code={d.code} />}
            {d.workspace === "url-check" && <LinkTriage code={d.code} />}

            {(() => { const hidden = new Set([d.workspace === "phish-inbox" ? "inbox.json" : "", d.workspace === "url-check" ? "urls.json" : ""]); const dl = d.attachments.filter((a) => !hidden.has(a.filename)); return dl.length > 0 && (
              <div className="card">
                <h3>Evidence</h3>
                {dl.map((a) => (
                  <div key={a.id} style={{ borderTop: "1px solid var(--line)", padding: "10px 0" }}>
                    <div className="row-wrap">
                      <div><strong className="mono">{a.filename}</strong><div className="hint">{fmtSize(a.size_bytes)} · sha256 {a.sha256.slice(0, 16)}…</div></div>
                      <div className="spacer" />
                      <a className="btn" href={`${base}/api/challenges/${d.code}/evidence/${a.id}`}><Download size={15} /> Download</a>
                    </div>
                    {/\.(png|jpe?g|gif|webp|bmp)$/i.test(a.filename) && (
                      <img src={`${base}/api/challenges/${d.code}/evidence/${a.id}`} alt={a.filename}
                           style={{ display: "block", maxWidth: "100%", marginTop: 10, borderRadius: 8, border: "1px solid var(--line)" }} />
                    )}
                    {/\.(wav|mp3|ogg|flac|m4a|aac)$/i.test(a.filename) && (
                      <audio controls preload="none" src={`${base}/api/challenges/${d.code}/evidence/${a.id}`}
                             style={{ display: "block", width: "100%", marginTop: 10 }} />
                    )}
                  </div>
                ))}
                <p className="hint" style={{ marginTop: 8 }}>Verify integrity with the listed SHA-256 before analysis.</p>
              </div>
            ); })()}

            <div className="card">
              <h3><Flag size={18} style={{ verticalAlign: "-3px" }} /> Submit answer</h3>
              <p className="hint">Expected format: <code>{d.flag_format}</code></p>
              {!d.closed && d.max_attempts == null && <p className="hint">You can try as many times as you need. Only a correct answer opens the next lab.</p>}

              {d.single_attempt && !d.closed && (
                <p className="err" style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
                  <ShieldAlert size={16} style={{ flex: "0 0 auto", marginTop: 2 }} />
                  <span><strong>One attempt only.</strong> A wrong answer closes this lab with <strong>0 points</strong> and unlocks the next one. Be sure before you submit.</span>
                </p>
              )}
              {d.forfeited && (
                <p className="err" style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <XCircle size={16} /> <span>This lab is <strong>closed</strong> — 0 points. The next lab has been unlocked.</span>
                </p>
              )}
              {!d.single_attempt && d.max_attempts != null && !d.closed && (
                <p className="hint" style={{ display: "flex", gap: 6, alignItems: "center" }}>
                  <AlertTriangle size={14} /> Limited to {d.max_attempts} attempts — {d.attempts_left} left.
                </p>
              )}

              {!d.submissions_open && <p className="err">Submissions are closed right now.</p>}
              <div key={fx?.key} className={fx?.kind === "wrong" ? "flag-wrong" : undefined}>
                <form onSubmit={submit} className="row" style={{ gap: 8, marginTop: 8 }}>
                  <input className="input mono" style={{ minWidth: 0 }} placeholder="CAW{...}" value={flag} onChange={(e) => setFlag(e.target.value)} disabled={d.closed || !d.submissions_open} required />
                  <button className="btn btn-primary" style={{ flex: "0 0 auto" }} disabled={busy || d.closed || !d.submissions_open}>{d.solved ? "Solved" : d.forfeited ? "Closed" : busy ? "Checking…" : "Submit"}</button>
                </form>
              </div>
              {msg && <p className={`${msg.ok ? "ok" : "err"}${fx?.kind === "correct" && msg.ok ? " flag-correct" : ""}`} style={{ marginTop: 10, display: "inline-block" }}>{msg.ok ? "✔ " : ""}{msg.t}</p>}
              {next && <p style={{ marginTop: 12 }}><Link href={`/challenges/${next.code}`} className="btn btn-primary">Go to the next lab</Link></p>}
              {last && <div style={{ marginTop: 12 }}><p>That was the last lab. You can end your CTF now.</p><Link href="/challenges#end-ctf" className="btn btn-primary">Go to End CTF</Link></div>}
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

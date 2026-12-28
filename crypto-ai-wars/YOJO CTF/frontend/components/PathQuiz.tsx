"use client";
// Path quiz (owner, 28 Dec): opens by itself for a signed-in participant who has not taken it, with no skip and no
// close. It ends with the player's path and a short explanation of all three. The server scores the answers and says
// when the quiz is needed (never while the competition runs). The window event "caw:show-path" shows the result again.
import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { api, ApiError } from "@/lib/api";
import "./PathQuiz.css";

const QUIET = /^\/(projector|admin|login|register|forgot-password|reset-password|verify-email)(\/|$)/;
type Track = "Offensive" | "Defensive" | "GRC";
type Result = { path: Track; percentages: Record<Track, number> };
type Quiz = { required: boolean; result: Result | null; questions: { scenario: string; options: string[] }[] };

// Same wording as the Academy (TEAM_INFO in login-live.js).
const INFO: Record<Track, { name: string; team: string; color: string; about: string; roles: string }> = {
  Offensive: { name: "Offensive Security", team: "Red Team", color: "var(--pq-off)", about: "You think like an attacker. You test websites, networks and apps the way real hackers would, with permission, and report the weak spots so they can be fixed.", roles: "Penetration Tester, Ethical Hacker, Bug Bounty Hunter" },
  Defensive: { name: "Defensive Security", team: "Blue Team", color: "var(--pq-def)", about: "You protect and respond. You watch systems, spot suspicious activity, investigate alerts and stop attacks before they cause damage.", roles: "SOC Analyst, Incident Responder, Threat Hunter" },
  GRC: { name: "GRC: Governance, Risk and Compliance", team: "Green Team", color: "var(--pq-grc)", about: "You build the rules and the plan. You write security policies, assess risks, run audits and make sure the organisation follows laws and standards.", roles: "GRC Analyst, IT Auditor, Compliance Officer" },
};
const TRACKS = Object.keys(INFO) as Track[];
// The sign-in cookie that scripts can read; it changes with every sign-in.
const signIn = () => document.cookie.match(/(?:^|; )caw_csrf=([^;]+)/)?.[1] ?? "";

export default function PathQuiz() {
  const path = usePathname() || "/";
  const box = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const checked = useRef("");
  const [quiz, setQuiz] = useState<Quiz | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [answers, setAnswers] = useState<number[]>([]);
  const [i, setI] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const open = !!result || !!quiz;

  // Ask the server once per sign-in, then wait for the intro or a banner to finish.
  useEffect(() => {
    const me = signIn();
    if (QUIET.test(path) || !me || checked.current === me) return;
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    api.get<Quiz>("/path-quiz").then((q) => {
      if (stop) return;
      if (!q.required) { checked.current = me; return; }
      const show = () => {
        if (document.querySelector('dialog[open], [aria-modal="true"]')) { timer = setTimeout(show, 400); return; }
        checked.current = me; setAnswers([]); setI(0); setErr(""); setQuiz(q);
      };
      show();
    }).catch(() => { /* the next page asks again */ });
    return () => { stop = true; clearTimeout(timer); };
  }, [path]);

  useEffect(() => {
    const again = () => api.get<Quiz>("/path-quiz").then((q) => q.result && setResult(q.result)).catch(() => {});
    addEventListener("caw:show-path", again);
    return () => removeEventListener("caw:show-path", again);
  }, []);

  useEffect(() => { if (open && !box.current?.open) box.current?.showModal(); }, [open]);
  useEffect(() => { if (open) { box.current?.scrollTo(0, 0); title.current?.focus(); } }, [open, i, result]);

  const finish = useCallback(() => { setQuiz(null); setResult(null); }, []);

  async function next() {
    if (!quiz || answers[i] === undefined) { setErr("Pick the answer closest to what you would do."); return; }
    setErr("");
    if (i < quiz.questions.length - 1) { setI(i + 1); return; }
    setBusy(true);
    try {
      setResult(await api.post<Result>("/path-quiz", { answers }));
      dispatchEvent(new Event("caw:path-saved"));
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) { location.href = "/login"; return; }
      setErr(e instanceof ApiError && e.status < 500 ? e.message : "Could not send your answers. They are kept here, please try again.");
    }
    setBusy(false);
  }

  if (!open) return null;
  const q = quiz?.questions[i];
  const tied = result ? TRACKS.filter((t) => t !== result.path && result.percentages[t] === result.percentages[result.path]) : [];
  return (
    <dialog ref={box} className="card pad-lg path-quiz" aria-labelledby="pq-title"
      onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); if (result) finish(); } }}
      onCancel={(e) => e.preventDefault()}
      onClose={() => box.current?.showModal() /* a browser may still close it, for example with the phone's Back gesture */}>
      {result ? (
        <div style={{ ["--c" as any]: INFO[result.path].color }}>
          <div className="kicker">Your path</div>
          <h2 id="pq-title" ref={title} tabIndex={-1} className="pq-path">{INFO[result.path].name}</h2>
          <p style={{ margin: 0 }}>Your answers fit the <b>{INFO[result.path].team}</b> best.{tied.length > 0 && ` It was a close tie with ${tied.join(" and ")}, so ${tied.length > 1 ? "those paths" : "that path"} can suit you too.`}</p>
          <div className="pq-bars">{TRACKS.map((t) => (
            <div key={t} style={{ display: "block", ["--c" as any]: INFO[t].color }}><div><b>{t}</b><b>{result.percentages[t]}%</b></div><span><i style={{ width: `${result.percentages[t]}%` }} /></span></div>
          ))}</div>
          <div className="pq-info">{[...TRACKS].sort((a, b) => Number(b === result.path) - Number(a === result.path)).map((t) => (
            <section key={t} data-mine={t === result.path || undefined} style={{ ["--c" as any]: INFO[t].color }}>
              <h3>{INFO[t].name} <small>{INFO[t].team}{t === result.path ? " · your path" : ""}</small></h3>
              <p>{INFO[t].about}</p>
              <p className="hint">Jobs: {INFO[t].roles}</p>
            </section>
          ))}</div>
          <div className="pq-foot"><span /><button type="button" className="btn btn-primary" onClick={finish}>Continue to the CTF</button></div>
        </div>
      ) : q && (
        <form onSubmit={(e) => { e.preventDefault(); next(); }}>
          <div className="row"><div className="kicker">Find your cyber path</div><div className="spacer" /><b>{i + 1} / {quiz.questions.length}</b></div>
          <div className="pq-steps" aria-hidden="true">{quiz.questions.map((_, k) => <i key={k} className={k <= i ? "on" : ""} />)}</div>
          {i === 0 && <p className="hint" style={{ marginTop: 0 }}>Real-life situations. There are no right or wrong answers, so pick what you would do.</p>}
          <h2 id="pq-title" ref={title} tabIndex={-1}>{q.scenario}</h2>
          <fieldset className="pq-opts" aria-labelledby="pq-title">{q.options.map((o, k) => (
            <label key={`${i}-${k}`} className="pq-opt"><input type="radio" name="pq" checked={answers[i] === k} onChange={() => { const a = [...answers]; a[i] = k; setAnswers(a); setErr(""); }} /><span>{o}</span></label>
          ))}</fieldset>
          {err && <p className="err" role="alert">{err}</p>}
          <div className="pq-foot">
            <button type="button" className="btn btn-ghost" disabled={!i || busy} onClick={() => { setErr(""); setI(i - 1); }}>Back</button>
            <button className="btn btn-primary" disabled={busy}>{busy ? "Working…" : i === quiz.questions.length - 1 ? "See my path" : "Next"}</button>
          </div>
        </form>
      )}
    </dialog>
  );
}

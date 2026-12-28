"use client";
// Path quiz (owner, 28 Dec): a page in the header. Every account gets its own 10 questions out of 500; the server picks
// and scores them. It ends with the player's path and a short explanation of all three.
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Nav from "@/components/Nav";
import Footer from "@/components/Footer";
import { api, ApiError } from "@/lib/api";
import "./path-quiz.css";

type Track = "Offensive" | "Defensive" | "GRC";
type Result = { path: Track; percentages: Record<Track, number> };
type Quiz = { result: Result | null; questions: { scenario: string; options: string[] }[] };

// Same wording as the Academy (TEAM_INFO in login-live.js).
const INFO: Record<Track, { name: string; team: string; color: string; about: string; roles: string }> = {
  Offensive: { name: "Offensive Security", team: "Red Team", color: "var(--pq-off)", about: "You think like an attacker. You test websites, networks and apps the way real hackers would, with permission, and report the weak spots so they can be fixed.", roles: "Penetration Tester, Ethical Hacker, Bug Bounty Hunter" },
  Defensive: { name: "Defensive Security", team: "Blue Team", color: "var(--pq-def)", about: "You protect and respond. You watch systems, spot suspicious activity, investigate alerts and stop attacks before they cause damage.", roles: "SOC Analyst, Incident Responder, Threat Hunter" },
  GRC: { name: "GRC: Governance, Risk and Compliance", team: "Green Team", color: "var(--pq-grc)", about: "You build the rules and the plan. You write security policies, assess risks, run audits and make sure the organisation follows laws and standards.", roles: "GRC Analyst, IT Auditor, Compliance Officer" },
};
const TRACKS = Object.keys(INFO) as Track[];

export default function PathQuiz() {
  const title = useRef<HTMLHeadingElement>(null);
  const [quiz, setQuiz] = useState<Quiz | null>(null);
  const [signedOut, setSignedOut] = useState(false);
  const [answers, setAnswers] = useState<number[]>([]);
  const [i, setI] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const result = quiz?.result;

  useEffect(() => {
    api.get<Quiz>("/path-quiz").then(setQuiz).catch((e) => {
      if (e instanceof ApiError && e.status === 401) setSignedOut(true);
      else setErr("Could not load the quiz. Please refresh the page.");
    });
  }, []);

  // Each new question, and the result, starts at its heading.
  function show(step: () => void) {
    setErr("");
    step();
    setTimeout(() => { title.current?.focus({ preventScroll: true }); title.current?.closest(".card")?.scrollIntoView({ block: "nearest" }); });
  }

  async function next() {
    if (!quiz) return;
    if (answers[i] === undefined) { setErr("Pick the answer closest to what you would do."); return; }
    if (i < quiz.questions.length - 1) { show(() => setI(i + 1)); return; }
    setErr("");
    setBusy(true);
    try {
      const r = await api.post<Result>("/path-quiz", { answers });
      show(() => setQuiz({ ...quiz, result: r }));
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) setErr("You were logged out. Please log in and take the quiz again.");
      else setErr(e instanceof ApiError && e.status < 500 ? e.message : "Could not send your answers. They are kept here, please try again.");
    }
    setBusy(false);
  }

  const q = quiz?.questions[i];
  const tied = result ? TRACKS.filter((t) => t !== result.path && result.percentages[t] === result.percentages[result.path]) : [];
  return (
    <>
      <Nav />
      <main className="container path-quiz" style={{ paddingTop: 28, paddingBottom: 40 }}>
        <header className="page-head">
          <div className="kicker">// FIND YOUR PATH</div>
          <h1 className="page-title">Path Quiz</h1>
          <p className="hint">Offensive, Defensive or GRC? Answer 10 real-life situations to see which side of cyber security suits you.</p>
        </header>
        <div className="card pad-lg">
          {result ? (
            <div style={{ ["--c" as any]: INFO[result.path].color }}>
              <b>Your path</b>
              <h2 ref={title} tabIndex={-1} className="pq-path">{INFO[result.path].name}</h2>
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
              <div className="pq-foot"><span /><Link href="/dashboard" className="btn btn-primary">Go to dashboard</Link></div>
            </div>
          ) : q ? (
            <form onSubmit={(e) => { e.preventDefault(); next(); }}>
              <div className="row"><span className="hint">There are no right or wrong answers.</span><div className="spacer" /><b style={{ whiteSpace: "nowrap" }}>{i + 1} / {quiz.questions.length}</b></div>
              <div className="pq-steps" aria-hidden="true">{quiz.questions.map((_, k) => <i key={k} className={k <= i ? "on" : ""} />)}</div>
              <h2 id="pq-title" ref={title} tabIndex={-1}>{q.scenario}{!q.scenario.endsWith("?") && <> What would you do?</>}</h2>
              <fieldset className="pq-opts" aria-labelledby="pq-title">{q.options.map((o, k) => (
                <label key={`${i}-${k}`} className="pq-opt"><input type="radio" name="pq" checked={answers[i] === k} onChange={() => { const a = [...answers]; a[i] = k; setAnswers(a); setErr(""); }} /><span>{o}</span></label>
              ))}</fieldset>
              {err && <p className="err" role="alert">{err}</p>}
              <div className="pq-foot">
                <button type="button" className="btn btn-ghost" disabled={!i || busy} onClick={() => show(() => setI(i - 1))}>Back</button>
                <button className="btn btn-primary" disabled={busy}>{busy ? "Working…" : i === quiz.questions.length - 1 ? "See my path" : "Next"}</button>
              </div>
            </form>
          ) : signedOut ? (
            <>
              <h2>Log in to take the quiz</h2>
              <p>Your result is saved with your CTF account. In a team, the team leader takes it with the team login.</p>
              <div className="row-wrap"><Link href="/login" className="btn btn-primary">Login</Link><Link href="/register" className="btn">Register</Link></div>
            </>
          ) : quiz ? <p style={{ margin: 0 }}>This quiz is for participants. The results are on the Admin page.</p>
            : err ? <p className="err" role="alert">{err}</p> : <div className="skeleton" style={{ height: 260 }} />}
        </div>
      </main>
      <Footer />
    </>
  );
}

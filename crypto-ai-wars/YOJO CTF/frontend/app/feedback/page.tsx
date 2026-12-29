"use client";
// The feedback form (owner, 29 Dec). It opens after End CTF, has no skip, and every question must be answered.
// The mascot congratulates first; the participation certificate comes after the form.
// The options are checked again in backend/app/services/feedback.py: keep both lists the same.
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Nav from "@/components/Nav";
import Footer from "@/components/Footer";
import type { Due } from "@/components/FeedbackGate";
import Certificates from "@/components/Certificates";
import YourRank, { type Me } from "@/components/YourRank";
import { api, ApiError } from "@/lib/api";
import "./feedback.css";

type Person = { team: string; certificate: string; person: number; done: boolean; full_name: string; registration_number: string; email: string; mobile: string; college: string; department: string; year_of_study: string };
type State = { due: Due; people: Person[] };
type Q = { key: string; label: string; labelFor?: (a: Record<string, string>) => string; options?: string[]; list?: string[]; max?: number; show?: (a: Record<string, string>) => boolean };

const RATING = ["Excellent", "Good", "Average", "Poor"];
const ABSENT = "I did not attend";
const attended = (a: Record<string, string>) => !!a.workshops && a.workshops !== ABSENT;
const PARTS: { title: string; note?: (a: Record<string, string>) => string; questions: Q[] }[] = [
  { title: "The CTF", questions: [
    { key: "overall", label: "How was the CTF?", options: RATING },
    { key: "difficulty", label: "How difficult were the missions?", options: ["Too easy", "Just right", "Too hard"] },
    { key: "organisation", label: "How were the organisation and support?", options: RATING },
    { key: "recommend", label: "Would you recommend this event to a friend?", options: ["Yes", "Maybe", "No"] },
  ] },
  { title: "The workshops", questions: [
    { key: "workshops", label: "How were the workshops?", options: [...RATING, ABSENT] },
    { key: "workshop", label: "Which workshop day did you like most?", options: ["Day 1", "Day 2"], show: attended },
    { key: "topic", label: "Which topic did you like?", labelFor: (a) => `Which topic did you like on ${a.workshop}?`, max: 200, show: (a) => attended(a) && !!a.workshop },
    { key: "trainer", label: "Which trainer's workshop did you like most?", options: ["Surya Sadanala", "Sumithra Vadisala", "Pramod Kumar Sadhu"], show: attended },
  ] },
  { title: "Your career", note: (a) => a.career_cyber === "No" ? "That is a good choice too. Knowing how to stay secure helps in every career." : a.yojo_interest === "Interested" ? "Yojo Solutions may contact you with the details above." : "", questions: [
    { key: "career_cyber", label: "Would you like to continue your career in cyber security?", options: ["Yes", "No"] },
    { key: "yojo_interest", label: "Would you like to start your journey with Yojo Solutions?", options: ["Interested", "Not interested"], show: (a) => a.career_cyber === "Yes" },
    { key: "career_path", label: "Which career would you like to choose?", max: 120, list: ["Software development", "Data science and AI", "Cloud and DevOps", "Networking", "Higher studies", "Government job", "Business"], show: (a) => a.career_cyber === "No" },
  ] },
  { title: "Your remarks", questions: [{ key: "remarks", label: "What did you like, and what should we improve?", max: 1000 }] },
];
const DETAILS: [keyof Person, string][] = [["full_name", "Name"], ["registration_number", "Registration number"], ["college", "College"], ["department", "Department"], ["year_of_study", "Year of study"], ["email", "Email"], ["mobile", "Mobile"]];

const bravoKey = (s: State) => `caw-bravo-${s.people[0].email}`; // students share computers

export default function Feedback() {
  const title = useRef<HTMLHeadingElement>(null);
  const [s, setS] = useState<State | null>(null);
  const [rank, setRank] = useState<Me | null>(null);
  const [signedOut, setSignedOut] = useState(false);
  const [who, setWho] = useState<number | null>(null);
  const [a, setA] = useState<Record<string, string>>({});
  const [sent, setSent] = useState("");
  const [missing, setMissing] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [greeted, setGreeted] = useState(true);

  async function load() {
    try {
      const r = await api.get<State>("/feedback");
      setS(r);
      setGreeted(!!sessionStorage.getItem(bravoKey(r)));
      if (r.people.length === 1) setWho(0);
      if (r.people.some((p) => p.done)) api.get<Me>("/dashboard").then(setRank).catch(() => {});
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) setSignedOut(true);
      else setErr("Could not load the form. Please refresh the page.");
    }
  }
  useEffect(() => { load(); }, []);

  const left = s?.people.filter((p) => !p.done) ?? [];
  const me = left.find((p) => p.person === who);
  const locked = !!s?.due && left.length > 0; // nobody leaves before every member has sent the form
  // Waiting for the others: let go as soon as the last one has sent it from another device.
  useEffect(() => {
    if (!sent || !locked) return;
    const timer = setInterval(() => { if (!document.hidden) load(); }, 20_000);
    return () => clearInterval(timer);
  }, [sent, locked]);
  const open = locked && !sent;
  const asked = PARTS.flatMap((p) => p.questions).filter((q) => !q.show || q.show(a));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    const blank = !me ? "person" : asked.find((q) => !a[q.key]?.trim())?.key;
    setMissing(blank ?? "");
    if (blank) {
      const el = document.getElementById(`fb-${blank}`);
      el?.scrollIntoView({ block: "center" });
      (el?.matches("select, input, textarea") ? el : el?.querySelector<HTMLElement>("input"))?.focus({ preventScroll: true });
      return;
    }
    setBusy(true);
    try {
      // Only the questions on screen: an answer hidden by a later change of mind is not sent.
      await api.post("/feedback", { person: me!.person, ...Object.fromEntries(asked.map((q) => [q.key, a[q.key].trim()])) });
      setSent(me!.full_name);
      setA({}); setWho(null);
      await load();
      setTimeout(() => { scrollTo(0, 0); title.current?.focus({ preventScroll: true }); });
    } catch (x) {
      setErr(x instanceof ApiError && x.status === 401 ? "You were logged out. Please log in again." : x instanceof ApiError && x.status < 500 ? x.message : "Could not send your feedback. Your answers are kept here, please try again.");
    }
    setBusy(false);
  }

  if (open && !greeted) return (
    <main className="container" style={{ paddingTop: 28, paddingBottom: 40 }}>
      <section className="card bravo">
        <div className="bravo-pic"><img src="/brand/mascot-thumbs-up.webp" width={900} height={784} alt="The Yojo Solutions husky gives a thumbs up" /></div>
        <div>
          <div className="kicker">// CTF COMPLETED</div>
          <h1 className="page-title" tabIndex={-1} ref={(el) => el?.focus()}>Congratulations!</h1>
          <p>{s!.people.length > 1 ? <>Well done, team <b>{s!.people[0].team}</b>.</> : <>Well done, <b>{s!.people[0].full_name}</b>.</>} You have successfully completed the Crypto AI Wars CTF.</p>
          <p>One last step: fill in the feedback form, and your participation certificate is ready to download.</p>
          <button type="button" className="btn btn-primary" onClick={() => { sessionStorage.setItem(bravoKey(s!), "1"); setGreeted(true); scrollTo(0, 0); }}>Continue to the feedback form</button>
        </div>
      </section>
    </main>
  );
  const need = (key: string) => missing === key && <p className="err" role="alert">Please answer this question.</p>;
  return (
    <>
      {s && !locked && <Nav />}
      <main className="container feedback" style={{ paddingTop: 28, paddingBottom: 40 }}>
        <header className="page-head">
          <div className="kicker">// CRYPTO AI WARS</div>
          <h1 className="page-title">Feedback</h1>
          {open && <p className="hint">Please answer every question. It takes about 2 minutes. Your certificate opens after you submit.</p>}
        </header>
        {signedOut ? (
          <div className="card pad-lg"><h2>Please log in</h2><p>The form belongs to your CTF account.</p><Link href="/login" className="btn btn-primary">Login</Link></div>
        ) : !s ? (err ? <p className="err" role="alert">{err}</p> : <div className="skeleton" style={{ height: 320 }} />)
        : sent || (s.due && !left.length) ? (<>
          <div className="card pad-lg">
            <h2 ref={title} tabIndex={-1}>{sent ? `Thank you, ${sent}` : "Thank you"}</h2>
            <p>{sent ? "Your feedback is saved." : "Your feedback is already saved."}</p>
            {rank && <YourRank me={rank} />}
            {left.length > 0 && <p><b>Still to fill in the form:</b> {left.map((p) => p.full_name).join(", ")}. This page stays open until everyone in the team has answered. They can do it here or on their own device with the team login.</p>}
            <div className="row-wrap">
              {left.length > 0 && <button type="button" className="btn btn-primary" onClick={() => setSent("")}>Next team member</button>}
              {!left.length && <Link href="/scoreboard" className="btn btn-primary">Scoreboard</Link>}
            </div>
          </div>
          <Certificates list={s.people} /></>
        ) : !s.due ? (
          <div className="card pad-lg"><h2>The form is not open yet</h2><p>It opens after you end your CTF, or when the CTF ends for everyone.</p><Link href="/challenges" className="btn btn-primary">Go to the challenges</Link></div>
        ) : (
          <form onSubmit={submit} noValidate>
            <section className="card pad-lg">
              <h2>Your details</h2>
              {s.people.length > 1 && <div className="field"><label htmlFor="fb-person">Who is filling in this form? *</label>
                <select id="fb-person" className="input" value={who ?? ""} onChange={(e) => { setWho(Number(e.target.value)); setMissing(""); }}>
                  <option value="" disabled>Choose your name</option>{left.map((p) => <option key={p.person} value={p.person}>{p.full_name}</option>)}
                </select>{need("person")}</div>}
              {me && <dl className="fb-details">{DETAILS.filter(([k]) => me[k]).map(([k, l]) => <div key={k}><dt>{l}</dt><dd>{me[k]}</dd></div>)}</dl>}
            </section>
            {PARTS.map((part) => (
              <section key={part.title} className="card pad-lg">
                <h2>{part.title}</h2>
                {part.questions.filter((q) => asked.includes(q)).map((q) => {
                  const set = (v: string) => { setA({ ...a, [q.key]: v }); if (missing === q.key) setMissing(""); };
                  return q.options ? (
                    <fieldset key={q.key} id={`fb-${q.key}`} className="fb-q"><legend>{q.label} *</legend>
                      <div>{q.options.map((o) => <label key={o}><input type="radio" name={q.key} checked={a[q.key] === o} onChange={() => set(o)} /><span>{o}</span></label>)}</div>
                      {need(q.key)}</fieldset>
                  ) : (
                    <div key={q.key} className="fb-q"><label htmlFor={`fb-${q.key}`}>{q.labelFor?.(a) ?? q.label} *</label>
                      {q.list ? <><input id={`fb-${q.key}`} className="input" list="fb-list" maxLength={q.max} value={a[q.key] ?? ""} onChange={(e) => set(e.target.value)} placeholder="Pick one or type your own" autoComplete="off" /><datalist id="fb-list">{q.list.map((o) => <option key={o} value={o} />)}</datalist></>
                        : <textarea id={`fb-${q.key}`} className="input" rows={q.key === "topic" ? 2 : 4} maxLength={q.max} value={a[q.key] ?? ""} onChange={(e) => set(e.target.value)} />}
                      {need(q.key)}</div>
                  );
                })}
                {part.note?.(a) && <p className="fb-note">{part.note(a)}</p>}
              </section>
            ))}
            {err && <p className="err" role="alert">{err}</p>}
            <button className="btn btn-primary" disabled={busy}>{busy ? "Sending…" : "Submit feedback"}</button>
          </form>
        )}
      </main>
      <Footer />
    </>
  );
}

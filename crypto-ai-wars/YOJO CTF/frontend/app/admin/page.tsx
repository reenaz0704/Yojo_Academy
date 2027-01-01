"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Nav from "@/components/Nav";
import Footer from "@/components/Footer";
import PersonDetails from "@/components/PersonDetails";
import FeedbackFilters from "@/components/FeedbackFilters";
import { api, ApiError } from "@/lib/api";

type Overview = {
  phase: string; stored_phase: string;
  totals: { people: number; participants: number; teams: number; submissions: number; successful_submissions: number; failed_submissions: number };
  challenge_solve_rates: { code: string; name: string; solves: number; status: string }[];
  top: { rank: number; name: string; total: number }[];
};
const TABS = ["Overview", "Challenges", "Participants", "Feedback", "Monitoring"] as const;

// The competition controls. Each one asks first, because it changes the site for every player at once.
const CONTROLS = {
  start: { label: "Start competition", done: "Competition started.", ask: "Start the competition for everyone now?\n\nMission 1 opens, answers are accepted and registration closes." },
  pause: { label: "Pause", done: "Competition paused.", ask: "Pause the competition?\n\nAnswers and hints stop until you press Resume. Scores are kept." },
  resume: { label: "Resume", done: "Competition running again.", ask: "Resume the competition?\n\nAnswers and hints are accepted again. Players who ended their own CTF early stay finished." },
  end: { label: "End competition", done: "Competition ended.", ask: "End the competition for everyone?\n\nNo more answers are accepted. Scores are kept. Every player gets the feedback form." },
} as const;
type Control = keyof typeof CONTROLS;
const CONTROLS_FOR: Record<string, Control[]> = {
  upcoming: ["start"], registration_open: ["start"], registration_closed: ["start"],
  active: ["pause", "end"], paused: ["resume", "end"], ended: ["resume"],
};
const PHASE_TEXT: Record<string, string> = {
  upcoming: "Not started. Missions are locked and players can register.",
  registration_open: "Not started. Missions are locked and players can register.",
  registration_closed: "Not started. Missions are locked and registration is closed.",
  active: "Running. Players can open missions and submit answers.",
  paused: "Paused. Answers and hints are not accepted.",
  ended: "Ended. Answers are not accepted.",
  results_published: "Ended, and the results are published.",
};

// One lower-case line per account, so the search finds a leader or a member by any of their details.
const searchText = (p: any) => [p, ...p.members].flatMap((x) => [x.full_name, x.email, x.mobile, x.registration_number, x.department]).concat(p.college, p.team || "single player", p.suspended ? "suspended" : "active").filter(Boolean).join(" ").toLowerCase();

const VIEWS = ["All", "Teams", "Single players", "Suspended"] as const;
type View = (typeof VIEWS)[number];
const inView = (p: any, v: View) => v === "All" || (v === "Suspended" ? p.suspended : v === "Teams" ? !!p.team : !p.team);
const headcount = (rows: any[]) => rows.reduce((n, p) => n + 1 + p.members.length, 0);

export default function Admin() {
  const router = useRouter();
  const [tab, setTab] = useState<(typeof TABS)[number]>("Overview");
  const [ov, setOv] = useState<Overview | null>(null);
  const [participants, setParticipants] = useState<any[]>([]);
  const [find, setFind] = useState("");
  const [view, setView] = useState<View>("All");
  const [ticked, setTicked] = useState<Set<number>>(new Set());
  const [openId, setOpenId] = useState<number | null>(null);
  const [subs, setSubs] = useState<any[]>([]);
  const [susp, setSusp] = useState<any>(null);
  const [audit, setAudit] = useState<any[]>([]);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  const base = process.env.NEXT_PUBLIC_API_BASE ?? "";
  function note(s: string) { setMsg(s); setErr(""); setTimeout(() => setMsg(""), 4000); }
  function fail(e: any) { setErr(e instanceof ApiError ? e.message : String(e)); }

  async function loadOverview() {
    try { setOv(await api.get("/admin/overview")); }
    catch (e) { if (e instanceof ApiError && (e.status === 401 || e.status === 403)) router.push("/login"); else fail(e); }
  }
  useEffect(() => { loadOverview(); }, []);
  useEffect(() => {
    if (tab === "Participants" || tab === "Feedback") api.get<{ participants: any[] }>("/admin/participants").then((d) => setParticipants(d.participants)).catch(fail);
    if (tab === "Monitoring") {
      api.get<{ submissions: any[] }>("/admin/submissions").then((d) => setSubs(d.submissions)).catch(fail);
      api.get("/admin/suspicious").then(setSusp).catch(fail);
      api.get<{ entries: any[] }>("/admin/audit").then((d) => setAudit(d.entries)).catch(fail);
    }
  }, [tab]);

  const [busy, setBusy] = useState(false);
  async function control(a: Control) {
    if (!confirm(CONTROLS[a].ask)) return;
    setBusy(true);
    try { await api.post(`/admin/competition/${a}`); note(CONTROLS[a].done); }
    catch (e) { fail(e); }
    await loadOverview();
    setBusy(false);
  }

  async function challengeAction(code: string, a: string) { try { await api.post(`/admin/challenges/${code}/${a}`); note(`${code} ${a}`); loadOverview(); } catch (e) { fail(e); } }
  async function participantAction(p: any, a: string) {
    if (a === "delete" && !confirm(`Delete ${p.full_name} (${p.email}) for good?\n\n${p.team ? `The whole team "${p.team}" (${p.members.length + 1} people), its` : "Their"} answers, points and feedback are deleted too. This cannot be undone.`)) return;
    if (a === "reopen" && !confirm(`Let ${p.team || p.full_name} answer challenges again?`)) return;
    try {
      await api.post(`/admin/participants/${p.id}/${a}`);
      note({ suspend: "Account suspended.", reactivate: "Account active again.", delete: "Account deleted.", reopen: "They can continue the CTF." }[a] ?? "Done.");
      if (a === "delete") setOpenId(null);
      setParticipants((await api.get<{ participants: any[] }>("/admin/participants")).participants);
      loadOverview();
    } catch (e) { fail(e); }
  }
  const picked = participants.filter((p) => ticked.has(p.id));
  function tick(rows: any[], on: boolean) {
    const next = new Set(ticked);
    rows.forEach((p) => (on ? next.add(p.id) : next.delete(p.id)));
    setTicked(next);
  }
  async function manyAction(a: "suspend" | "reactivate" | "delete") {
    // Reactivate and suspend skip the accounts that are already so.
    const rows = picked.filter((p) => a === "delete" || p.suspended === (a === "reactivate"));
    const names = rows.slice(0, 8).map((p) => p.team ? `${p.team} (${p.full_name})` : p.full_name).join("\n") + (rows.length > 8 ? `\nand ${rows.length - 8} more` : "");
    const what = `${rows.length} ${rows.length === 1 ? "account" : "accounts"} (${headcount(rows)} people)`;
    if (a === "delete") {
      const typed = prompt(`Delete ${what} for good?\n\n${names}\n\nTheir answers, points, feedback and certificates are deleted too. This cannot be undone.\n\nType DELETE to continue.`);
      if (typed === null) return;
      if (typed.trim() !== "DELETE") return fail("Nothing was deleted. Type the word DELETE in capital letters.");
    } else if (!confirm(a === "suspend" ? `Suspend ${what}?\n\n${names}\n\nThey cannot log in or play until you reactivate them.` : `Reactivate ${what}?\n\n${names}`)) return;
    setBusy(true);
    try {
      await api.post(`/admin/participants-many/${a}`, { ids: rows.map((p) => p.id) });
      note(`${what} ${{ suspend: "suspended", reactivate: "active again", delete: "deleted" }[a]}.`);
      if (a !== "suspend") setTicked(new Set()); // after Suspend they stay ticked, ready for Delete
    } catch (e) { fail(e); }
    try { setParticipants((await api.get<{ participants: any[] }>("/admin/participants")).participants); } catch (e) { fail(e); }
    loadOverview();
    setBusy(false);
  }
  const shown = participants.filter((p) => inView(p, view) && find.toLowerCase().split(/\s+/).every((w) => searchText(p).includes(w)));
  const opened = participants.find((p) => p.id === openId);

  return (
    <>
      <Nav />
      <main className="container" style={{ paddingTop: 24, paddingBottom: 40 }}>
        <div className="row-wrap">
          <h2 style={{ margin: 0 }}>Admin console</h2>
          {ov && <span className="tag cat">{ov.phase.replace("_", " ")}</span>}
        </div>
        <div className="row-wrap" style={{ margin: "14px 0", gap: 8 }}>
          {TABS.map((t) => <button key={t} className={`btn ${tab === t ? "btn-primary" : "btn-ghost"}`} onClick={() => setTab(t)}>{t}</button>)}
        </div>
        {ov && (
          <div className="card" style={{ marginBottom: 18 }}>
            <div className="row-wrap" style={{ gap: 12 }}>
              <div><h3 style={{ margin: 0 }}>Competition</h3><p className="hint" style={{ margin: "4px 0 0" }}>{PHASE_TEXT[ov.phase] ?? ov.phase}</p></div>
              <div className="spacer" />
              {(CONTROLS_FOR[ov.phase] ?? []).map((a) => (
                <button key={a} className={`btn ${a === "start" || a === "resume" ? "btn-primary" : ""}`} disabled={busy} onClick={() => control(a)}>{CONTROLS[a].label}</button>
              ))}
            </div>
          </div>
        )}
        {msg && <p className="ok" role="status">{msg}</p>}
        {err && <p className="err">{err}</p>}

        {tab === "Overview" && ov && (
          <>
            <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))" }}>
              {[["Total participants", ov.totals.people], ["Accounts", ov.totals.participants], ["Teams", ov.totals.teams], ["Submissions", ov.totals.submissions], ["Correct", ov.totals.successful_submissions], ["Failed", ov.totals.failed_submissions]].map(([l, v]) => (
                <div key={l} className="kpi"><div className="v">{v}</div><div className="l">{l}</div></div>
              ))}
            </div>
            <div className="card" style={{ marginTop: 18 }}>
              <h3>Top 10</h3>
              <table className="board"><tbody>{ov.top.map((e) => <tr key={e.rank}><td className={`rank rank-${e.rank}`}>{e.rank}</td><td>{e.name}</td><td className="mono">{e.total}</td></tr>)}</tbody></table>
            </div>
          </>
        )}

        {tab === "Challenges" && ov && (
          <div className="card">
            <h3>Challenges</h3>
            <table className="board"><thead><tr><th>Code</th><th>Name</th><th>Solves</th><th>Status</th><th></th></tr></thead>
              <tbody>{ov.challenge_solve_rates.map((c) => (
                <tr key={c.code}><td className="mono">{c.code}</td><td>{c.name}</td><td>{c.solves}</td><td><span className="tag">{c.status}</span></td>
                  <td className="row-wrap" style={{ gap: 6 }}>
                    {c.status === "published"
                      ? <><button className="btn btn-ghost" onClick={() => challengeAction(c.code, "lock")}>Lock</button><button className="btn btn-ghost" onClick={() => challengeAction(c.code, "unpublish")}>Unpublish</button></>
                      : <button className="btn btn-ghost" onClick={() => challengeAction(c.code, "publish")}>Publish</button>}
                  </td></tr>
              ))}</tbody>
            </table>
            <p className="hint" style={{ marginTop: 8 }}>Challenge content (evidence, flags, hints, points) is authored in the private <code>challenges/</code> tree and applied with <code>seed_challenges</code>; flags are stored only as HMAC digests.</p>
          </div>
        )}

        {tab === "Participants" && (
          <div className="card">
            <div className="row-wrap" style={{ gap: 8 }}><h3 style={{ margin: 0 }}>Participants ({headcount(participants)} people)</h3><div className="spacer" />
              <a className="btn" href={`${base}/api/admin/export/feedback`}>Feedback CSV ({participants.reduce((n, p) => n + Object.keys(p.survey?.feedback ?? {}).length, 0)})</a>
              <a className="btn" href={`${base}/api/admin/export/participants`}>Export CSV</a></div>
            <div className="row-wrap people-views" role="group" aria-label="Which accounts to show">
              {VIEWS.map((v) => <button key={v} type="button" className={`btn ${view === v ? "btn-primary" : "btn-ghost"}`} aria-pressed={view === v} onClick={() => setView(v)}>{v} ({participants.filter((p) => inView(p, v)).length})</button>)}
            </div>
            <input type="search" className="input people-search" placeholder="Search name, email, phone, college or team" aria-label="Search participants" value={find} onChange={(e) => setFind(e.target.value)} />
            <p className="hint" role="status">{find.trim() ? `${shown.length} of ${participants.length} accounts found. ` : ""}Click a row to see all details. Tick rows to suspend or delete many at once.</p>
            {([["Teams", shown.filter((p) => p.team)], ["Single players", shown.filter((p) => !p.team)]] as const).filter(([, rows]) => rows.length > 0).map(([title, rows]) => {
              const all = rows.every((p) => ticked.has(p.id));
              const teams = title === "Teams";
              return (
                <section key={title} className="people-group">
                  <h4>{title} <span>{teams ? `${rows.length} ${rows.length === 1 ? "team" : "teams"}, ${headcount(rows)} people` : `${rows.length} ${rows.length === 1 ? "person" : "people"}`}</span></h4>
                  <div className="people-scroll"><table className="board people">
                    <thead><tr><th><input type="checkbox" aria-label={`Tick all ${title.toLowerCase()} shown`} checked={all} onChange={() => tick(rows, !all)} /></th>{teams ? <><th>Team</th><th>Leader</th><th>Members</th></> : <><th>Name</th><th>Email</th></>}<th>Phone</th><th>College</th><th>Status</th><th></th></tr></thead>
                    <tbody>{rows.map((p) => (
                      <tr key={p.id} data-ticked={ticked.has(p.id) || undefined} onClick={() => setOpenId(p.id)}>
                        <td onClick={(e) => e.stopPropagation()}><input type="checkbox" aria-label={`Tick ${p.team || p.full_name}`} checked={ticked.has(p.id)} onChange={() => tick([p], !ticked.has(p.id))} /></td>
                        {teams ? <>
                          <td><button type="button" className="people-name">{p.team}</button><div className="hint">{p.members.length + 1} {p.members.length ? "people" : "person"}</div></td>
                          <td>{p.full_name}<div className="hint">{p.email}</div></td>
                          <td>{p.members.map((m: any) => m.full_name).join(", ") || "\u2014"}</td>
                        </> : <><td><button type="button" className="people-name">{p.full_name}</button></td><td>{p.email}</td></>}
                        <td className="mono">{p.mobile || "\u2014"}</td><td>{p.college || "\u2014"}</td>
                        <td>{p.suspended ? <span className="tag extreme">suspended</span> : <span className="tag">active</span>}</td>
                        <td onClick={(e) => e.stopPropagation()}>{p.suspended
                          ? <><button className="btn btn-ghost" onClick={() => participantAction(p, "reactivate")}>Reactivate</button><button className="btn btn-ghost" style={{ color: "var(--error)" }} onClick={() => participantAction(p, "delete")}>Delete</button></>
                          : <button className="btn btn-ghost" onClick={() => participantAction(p, "suspend")}>Suspend</button>}</td>
                      </tr>
                    ))}</tbody>
                  </table></div>
                </section>
              );
            })}
            {participants.length > 0 && !shown.length && <p>No accounts here.</p>}
            {picked.length > 0 && (
              <div className="people-bar" role="region" aria-label="Ticked accounts">
                <b>{picked.length} {picked.length === 1 ? "account" : "accounts"} ticked ({headcount(picked)} people)</b>
                {picked.some((p) => !p.suspended) && <button type="button" className="btn" disabled={busy} onClick={() => manyAction("suspend")}>Suspend all</button>}
                {picked.some((p) => p.suspended) && <button type="button" className="btn" disabled={busy} onClick={() => manyAction("reactivate")}>Reactivate all</button>}
                <button type="button" className="btn" style={{ color: "var(--error)" }} disabled={busy || picked.some((p) => !p.suspended)} onClick={() => manyAction("delete")}>Delete all</button>
                <button type="button" className="btn btn-ghost" onClick={() => setTicked(new Set())}>Clear</button>
                {picked.some((p) => !p.suspended) && <span className="hint">Suspend them first, then you can delete them.</span>}
              </div>
            )}
          </div>
        )}

        {tab === "Feedback" && <FeedbackFilters participants={participants} onOpen={setOpenId} />}
        {opened && <PersonDetails key={opened.id} p={opened} onClose={() => setOpenId(null)} onAction={(a) => participantAction(opened, a)} />}

        {tab === "Monitoring" && (
          <>
            <div className="card">
              <div className="row-wrap"><h3 style={{ margin: 0 }}>Review signals</h3><div className="spacer" /><a className="btn" href={`${base}/api/admin/export/scoreboard`}>Scoreboard CSV</a></div>
              <p className="hint">{susp?.note}</p>
              {susp?.high_failure_rate?.length ? (
                <table className="board"><thead><tr><th>Competitor</th><th>Failed submissions</th></tr></thead>
                  <tbody>{susp.high_failure_rate.map((s: any, i: number) => <tr key={i}><td>{s.competitor}</td><td>{s.failed_submissions}</td></tr>)}</tbody></table>
              ) : <p className="hint">No high-failure-rate competitors flagged.</p>}
            </div>
            <div className="card" style={{ marginTop: 16 }}>
              <h3>Recent submissions</h3>
              <table className="board"><thead><tr><th>When</th><th>User</th><th>Challenge</th><th>IP address</th><th>Result</th></tr></thead>
                <tbody>{subs.slice(0, 40).map((s) => <tr key={s.id}><td className="mono" style={{ fontSize: 12 }}>{new Date(s.at).toLocaleString()}</td><td>{s.user}</td><td className="mono">{s.challenge}</td><td className="mono" style={{ fontSize: 12 }}>{s.ip ?? ""}</td><td>{s.correct ? <span className="ok">correct</span> : <span className="hint">incorrect</span>}</td></tr>)}</tbody></table>
            </div>
            <div className="card" style={{ marginTop: 16 }}>
              <h3>Audit log</h3>
              <table className="board"><thead><tr><th>When</th><th>Action</th><th>Target</th></tr></thead>
                <tbody>{audit.slice(0, 40).map((a) => <tr key={a.id}><td className="mono" style={{ fontSize: 12 }}>{new Date(a.created_at).toLocaleString()}</td><td>{a.action}</td><td>{a.target}</td></tr>)}</tbody></table>
            </div>
          </>
        )}
      </main>
      <Footer />
    </>
  );
}

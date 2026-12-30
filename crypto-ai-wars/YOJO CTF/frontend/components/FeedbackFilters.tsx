"use client";
// The admin's Feedback tab: who answered what, with a count on every answer (owner, 30 Dec).
// Answers ticked in one question are added together; different questions narrow the list down.
import { useMemo, useState } from "react";
import { MOODS, mood } from "@/lib/remarks";

type Row = { key: string; account: number; team: string; full_name: string; registration_number: string; email: string; mobile: string; college: string; department: string; year_of_study: string; a: Record<string, string>; mood: string };
type Option = { label: string; is: (r: Row) => boolean };
type Question = { id: string; title: string; options: Option[] };

const one = (key: string, ...values: string[]): Option[] => values.map((v) => ({ label: v, is: (r) => r.a[key] === v }));
const rated = (key: string): Option[] => [{ label: "Liked it", is: (r) => ["Excellent", "Good"].includes(r.a[key]) }, ...one(key, "Excellent", "Good", "Average", "Poor")];
const QUESTIONS: Question[] = [
  { id: "career_cyber", title: "Career in cyber security", options: one("career_cyber", "Yes", "No") },
  { id: "yojo_interest", title: "Yojo Solutions", options: one("yojo_interest", "Interested", "Not interested") },
  { id: "overall", title: "The CTF", options: rated("overall") },
  { id: "organisation", title: "Organisation and support", options: rated("organisation") },
  { id: "workshops", title: "The workshops", options: [...rated("workshops"), ...one("workshops", "I did not attend")] },
  { id: "workshop", title: "Workshop day liked most", options: one("workshop", "Day 1", "Day 2") },
  { id: "difficulty", title: "Difficulty of the missions", options: one("difficulty", "Too easy", "Just right", "Too hard") },
  { id: "recommend", title: "Would recommend the event", options: one("recommend", "Yes", "Maybe", "No") },
  { id: "mood", title: "Remarks", options: MOODS.map((m) => ({ label: m, is: (r: Row) => r.mood === m })) },
];
const COLUMNS: [string, (r: Row) => string][] = [
  ["Name", (r) => r.full_name], ["Registration number", (r) => r.registration_number], ["Team", (r) => r.team || "Single player"], ["Email", (r) => r.email], ["Mobile", (r) => r.mobile],
  ["College", (r) => r.college], ["Department", (r) => r.department], ["Year of study", (r) => r.year_of_study],
  ["Career in cyber security", (r) => r.a.career_cyber], ["Yojo Solutions", (r) => r.a.yojo_interest], ["Other career", (r) => r.a.career_path],
  ["CTF", (r) => r.a.overall], ["Organisation", (r) => r.a.organisation], ["Workshops", (r) => r.a.workshops], ["Workshop day", (r) => r.a.workshop], ["Topic they liked", (r) => r.a.topic],
  ["Difficulty", (r) => r.a.difficulty], ["Would recommend", (r) => r.a.recommend], ["Kind of remark", (r) => r.mood], ["Remarks", (r) => r.a.remarks],
];
const TONE: Record<string, string> = { [MOODS[0]]: "tag easy", [MOODS[1]]: "tag medium", [MOODS[2]]: "tag extreme", [MOODS[3]]: "tag" };

// Excel runs a cell that starts like a formula, and the text comes from students.
const cell = (v = "") => `"${(/^[=+\-@\t\r]/.test(v) ? "'" + v : v).replace(/"/g, '""')}"`;
function download(rows: Row[]) {
  const csv = "\ufeff" + [COLUMNS.map(([h]) => cell(h)), ...rows.map((r) => COLUMNS.map(([, get]) => cell(get(r))))].map((l) => l.join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  Object.assign(document.createElement("a"), { href: url, download: "caw_feedback_list.csv" }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function rowsOf(participants: any[]): Row[] {
  return participants.flatMap((p) => [p, ...p.members].flatMap((x, n) => {
    const a = p.survey?.feedback?.[n];
    return a ? [{ key: `${p.id}-${n}`, account: p.id, team: p.team ?? "", full_name: x.full_name ?? "", registration_number: x.registration_number ?? "", email: x.email ?? "", mobile: x.mobile ?? "", college: p.college ?? "", department: x.department ?? "", year_of_study: x.year_of_study ?? "", a, mood: mood(a.remarks ?? "") }] : [];
  }));
}

export default function FeedbackFilters({ participants, onOpen }: { participants: any[]; onOpen: (account: number) => void }) {
  const [on, setOn] = useState<Record<string, string[]>>({});
  const [find, setFind] = useState("");
  const rows = useMemo(() => rowsOf(participants), [participants]);
  const people = participants.reduce((n, p) => n + 1 + p.members.length, 0);

  const words = find.toLowerCase().split(/\s+/).filter(Boolean);
  const found = rows.filter((r) => { const s = [r.full_name, r.team, r.registration_number, r.email, r.mobile, r.a.topic, r.a.remarks, r.a.career_path].join(" ").toLowerCase(); return words.every((w) => s.includes(w)); });
  const fits = (r: Row, q: Question) => !on[q.id]?.length || q.options.some((o) => on[q.id].includes(o.label) && o.is(r));
  const shown = found.filter((r) => QUESTIONS.every((q) => fits(r, q)));
  const filtering = words.length > 0 || Object.values(on).some((v) => v.length);
  const toggle = (id: string, label: string) => setOn((v) => ({ ...v, [id]: v[id]?.includes(label) ? v[id].filter((x) => x !== label) : [...(v[id] ?? []), label] }));

  return (
    <div className="card">
      <div className="row-wrap" style={{ gap: 8 }}>
        <h3 style={{ margin: 0 }}>Feedback ({rows.length} of {people} people)</h3><div className="spacer" />
        <button type="button" className="btn" disabled={!shown.length} onClick={() => download(shown)}>Download this list ({shown.length})</button>
      </div>
      <div className="fb-filters">
        {QUESTIONS.map((q) => {
          // The number on an answer: how many you would see with it, next to what is chosen in the other questions.
          const base = found.filter((r) => QUESTIONS.every((x) => x === q || fits(r, x)));
          return (
            <fieldset key={q.id}><legend>{q.title}</legend>
              {q.options.map((o) => { const active = !!on[q.id]?.includes(o.label); return (
                <button key={o.label} type="button" className="fb-chip" aria-pressed={active} onClick={() => toggle(q.id, o.label)}>{o.label} <b>{base.filter(o.is).length}</b></button>
              ); })}
            </fieldset>
          );
        })}
      </div>
      <p className="hint">Remarks are sorted by their words, so a few can be in the wrong group. &quot;Liked it&quot; means Excellent or Good.</p>
      <div className="row-wrap" style={{ gap: 10 }}>
        <input type="search" className="input people-search" placeholder="Search name, team, phone, topic or remark" aria-label="Search feedback" value={find} onChange={(e) => setFind(e.target.value)} />
        {filtering && <button type="button" className="btn btn-ghost" onClick={() => { setOn({}); setFind(""); }}>Clear filters</button>}
      </div>
      <p role="status"><b>{shown.length} {shown.length === 1 ? "person" : "people"}</b>{filtering ? ` of ${rows.length}` : ""}. Click a name to see all details.</p>
      {shown.length > 0 && <div className="people-scroll"><table className="board fb-table">
        <thead><tr><th>Name</th><th>Contact</th><th>Cyber career</th><th>Yojo Solutions</th><th>CTF</th><th>Organisation</th><th>Workshops</th><th>Remarks</th></tr></thead>
        <tbody>{shown.map((r) => (
          <tr key={r.key}>
            <td><button type="button" className="people-name" onClick={() => onOpen(r.account)}>{r.full_name}</button><div className="hint">{r.team || "Single player"}<br />{r.registration_number}</div></td>
            <td><span className="mono">{r.mobile}</span><div className="hint">{r.email}</div></td>
            <td>{r.a.career_cyber}{r.a.career_path && <div className="hint">{r.a.career_path}</div>}</td><td>{r.a.yojo_interest || "\u2014"}</td>
            <td>{r.a.overall}</td><td>{r.a.organisation}</td><td>{r.a.workshops}</td>
            <td className="fb-remark"><span className={TONE[r.mood]}>{r.mood}</span><p>{r.a.remarks}</p></td>
          </tr>
        ))}</tbody>
      </table></div>}
      {participants.length > 0 && !shown.length && <p>{rows.length ? "Nobody matches these filters." : "No feedback yet."}</p>}
    </div>
  );
}

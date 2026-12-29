"use client";
// Everything we know about one CTF account, opened from its row in the admin's participants list.
import { useEffect, useRef } from "react";

const list = (rows: [string, unknown][]) => (
  <dl className="person-grid">{rows.filter(([, v]) => v !== undefined && v !== null && v !== "").map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{String(v)}</dd></div>)}</dl>
);
const career = (a: any): [string, unknown][] => [["Career in cyber security", a?.career_cyber], ["Other career", a?.career_path]];
const when = (s?: string) => s && new Date(s).toLocaleString();

export default function PersonDetails({ p, onClose, onAction }: { p: any; onClose: () => void; onAction: (action: string) => void }) {
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => { box.current?.showModal(); }, []);
  const s = p.survey ?? {};
  const people = [p, ...p.members];
  const feedback = Object.entries<any>(s.feedback ?? {});
  return (
    <dialog ref={box} className="card pad-lg person-box" aria-labelledby="person-name" onClose={onClose} onClick={(e) => { if (e.target === e.currentTarget) box.current?.close(); }}>
      <div className="row-wrap" style={{ gap: 10 }}>
        <h2 id="person-name">{p.full_name}</h2>
        <span className={p.suspended ? "tag extreme" : "tag"}>{p.suspended ? "suspended" : "active"}</span>
        <div className="spacer" />
        <button type="button" className="btn" onClick={() => box.current?.close()}>Close</button>
      </div>
      <h3>{p.team ? "Team leader" : "Single player"}</h3>
      {list([["Team", p.team], ["Email", p.email], ["Mobile", p.mobile], ["College", p.college], ["Registration number", p.registration_number], ["Department", p.department], ["Year of study", p.year_of_study], ["Registered", when(p.created_at)], ["Ended their CTF", when(s.ended_at)]])}
      {p.members.length > 0 && <><h3>Team members ({p.members.length})</h3>{p.members.map((m: any, i: number) => (
        <div key={i} className="person-member">{list([["Name", m.full_name], ["Email", m.email], ["Mobile", m.mobile], ["Registration number", m.registration_number], ["Department", m.department], ["Year of study", m.year_of_study], ...career(m)])}</div>
      ))}</>}
      {(s.career_cyber || s.quiz) && <><h3>Registration answers and path quiz</h3>
        {list([...career(s), ["Workshop", s.workshop_rating], ["Interesting topic", s.workshop_topic], ["Path quiz", s.quiz?.path], ["Path quiz scores", s.quiz && ["Offensive", "Defensive", "GRC"].map((t) => `${t} ${s.quiz.percentages[t]}%`).join(", ")]])}</>}
      {feedback.length > 0 && <><h3>Feedback ({feedback.length} of {people.length})</h3>{feedback.map(([n, a]) => (
        <div key={n} className="person-member">{list([["From", people[Number(n)]?.full_name], ["CTF", a.overall], ["Difficulty", a.difficulty], ["Organisation", a.organisation], ["Would recommend", a.recommend], ["Workshops", a.workshops], ["Workshop day liked most", a.workshop], ["Topic they liked", a.topic], ["Favourite trainer", a.trainer], ...career(a), ["Yojo Solutions", a.yojo_interest], ["Remarks", a.remarks]])}</div>
      ))}</>}
      {feedback.length > 0 && feedback.length < people.length && <p><b>Feedback still missing from:</b> {people.filter((_, n) => !s.feedback[n]).map((x) => x.full_name).join(", ")}</p>}
      <div className="row-wrap" style={{ gap: 8, marginTop: 22 }}>
        {s.ended_at && <button type="button" className="btn" onClick={() => onAction("reopen")}>Let them continue the CTF</button>}
      </div>
    </dialog>
  );
}

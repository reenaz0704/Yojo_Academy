"use client";
// The End CTF button under the challenges. While the CTF runs it works only after the player ticks the box.
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Flag } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import type { Due } from "@/components/FeedbackGate";

type State = { due: Due; can_end: boolean; unanswered: number; people: { done: boolean }[] };

export default function EndCtf() {
  const router = useRouter();
  const [s, setS] = useState<State | null>(null);
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => { api.get<State>("/feedback").then(setS).catch(() => {}); }, []);
  if (!s?.can_end) return null;

  async function end() {
    setBusy(true); setErr("");
    try { await api.post("/feedback/end"); router.push("/feedback"); }
    catch (e) { setErr(e instanceof ApiError && e.status < 500 ? e.message : "Could not end your CTF. Please try again."); setBusy(false); }
  }
  const team = s.people.length > 1;
  const over = s.due !== null;
  return (
    <section id="end-ctf" className="card pad-lg end-ctf">
      <h2>{over ? "Your CTF is over" : "Finished? End your CTF"}</h2>
      {over ? <p>Your challenges are submitted and your score is saved. {s.people.every((p) => p.done) ? "Thank you for your feedback." : "Please fill in the feedback form."}</p> : <>
        <p>This submits your challenges and opens the feedback form. Your participation certificate comes after it. After that {team ? "nobody in your team" : "you"} can{team ? "" : "not"} answer {team ? "any more challenges" : "any more challenges"}.</p>
        <p><b>{s.unanswered === 0 ? "You have answered every challenge." : `${s.unanswered} ${s.unanswered === 1 ? "challenge has" : "challenges have"} no answer yet.`}</b></p>
        <label className="end-sure"><input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} /> {team ? "Our whole team wants" : "I want"} to end the CTF and submit</label>
      </>}
      {err && <p className="err" role="alert">{err}</p>}
      <button type="button" className="btn btn-primary" disabled={busy || (!over && !sure)} onClick={over ? () => router.push("/feedback") : end}><Flag size={15} /> {over ? "Open the feedback page" : busy ? "Ending…" : "End CTF"}</button>
    </section>
  );
}

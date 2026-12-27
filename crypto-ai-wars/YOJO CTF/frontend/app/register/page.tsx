"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Eye, EyeOff } from "lucide-react";
import KeyExchange from "@/components/KeyExchange";
import Nav from "@/components/Nav";
import Footer from "@/components/Footer";
import PasswordRules from "@/components/PasswordRules";
import { api, ApiError } from "@/lib/api";
import { useGuestOnly } from "@/lib/useGuestOnly";
import { passwordProblem } from "@/lib/password";

const MIN_TEAM = 2; // with the leader; same numbers in backend/app/core/config.py
const MAX_TEAM = 4;
const newMember = () => ({ key: Math.random().toString(36).slice(2), full_name: "", registration_number: "", email: "", mobile: "", department: "", year_of_study: "" });
const MEMBER_LABELS = { full_name: "Full name", registration_number: "College registration number", email: "Email", mobile: "Mobile", department: "Department", year_of_study: "Year of study" };
const digits = (s: string) => s.replace(/\D/g, "").slice(0, 10);

const LABELS = { full_name: "Full name", email: "Email", mobile: "Mobile", college: "College", department: "Department", year_of_study: "Year of study", registration_number: "College registration number" };

export default function Register() {
  const router = useRouter();
  const guest = useGuestOnly();
  const [f, setF] = useState({ team_name: "", full_name: "", email: "", password: "", mobile: "", college: "", department: "", year_of_study: "", registration_number: "" });
  const [kind, setKind] = useState<"" | "single" | "leader">("");
  const leader = kind === "leader";
  const [members, setMembers] = useState(() => Array.from({ length: MAX_TEAM - 1 }, newMember));
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });
  const setMember = (i: number, k: string, v: string) => setMembers(members.map((m, j) => (j === i ? { ...m, [k]: v } : m)));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    if (!kind) { setErr("Please choose: single player or team leader."); return; }
    if (leader && !f.team_name.trim()) { setErr("Please fill in: Team name."); return; }
    const blank = Object.entries(LABELS).find(([k]) => !f[k as keyof typeof f].trim());
    if (blank) { setErr(`Please fill in: ${blank[1]}.`); return; }
    if (f.mobile.length !== 10) { setErr("Mobile number must be exactly 10 digits."); return; }
    for (const [i, m] of (leader ? members : []).entries()) {
      const empty = Object.entries(MEMBER_LABELS).find(([k]) => !m[k as keyof typeof m].trim());
      if (empty) { setErr(`Member ${i + 2}: please fill in ${empty[1]}.`); return; }
      if (m.mobile.length !== 10) { setErr(`Member ${i + 2}: mobile number must be exactly 10 digits.`); return; }
    }
    const weak = passwordProblem(f.password);
    if (weak) { setErr(weak); return; }
    if (f.password !== confirm) { setErr("Passwords do not match."); return; }
    setBusy(true);
    try {
      await api.post("/auth/register", { ...f, participation: kind, team_name: leader ? f.team_name : "", members: leader ? members.map(({ key, ...m }) => m) : [] });
      router.push("/dashboard");
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : "Registration failed.");
    } finally { setBusy(false); }
  }

  if (!guest) return (<><Nav /><main className="container" style={{ maxWidth: 640, paddingTop: 48, paddingBottom: 48 }} aria-busy="true"><div className="skeleton" style={{ height: 320 }} /></main><Footer /></>);

  return (
    <>
      <Nav />
      <main className="container" style={{ maxWidth: 640, paddingTop: 36, paddingBottom: 40 }}>
        <div className="card pad-lg">
          <KeyExchange />
          <h2>Register for the CTF</h2>
          <p className="hint">Yojo Solutions × Vignan — Crypto AI Wars</p>
          <form onSubmit={submit} style={{ marginTop: 16 }}>
            <div className="field">
              <label htmlFor="reg-kind">I am registering as *</label>
              <select id="reg-kind" className="input" value={kind} onChange={(e) => { setKind(e.target.value as typeof kind); setErr(""); }} aria-describedby="reg-kind-hint" required>
                <option value="" disabled>Choose one</option>
                <option value="single">Single player</option>
                <option value="leader">Team leader</option>
              </select>
              <p className="hint" id="reg-kind-hint" style={{ marginTop: 6 }}>{leader
                ? `Fill in your details and every member's details. A team has ${MIN_TEAM} to ${MAX_TEAM} people, including you. Your members do not register.`
                : kind === "single" ? "You play alone. Only your own details are needed."
                : "In a team, only the team leader registers. The members do not."}</p>
            </div>
            {kind && <>
            {leader && <div className="field"><label htmlFor="reg-team">Team name *</label><input id="reg-team" className="input" value={f.team_name} onChange={set("team_name")} maxLength={40} placeholder="Shown on the scoreboard" required /></div>}
            <h3 className="reg-part">{leader ? "Team leader" : "Your details"}</h3>
            <div className="grid reg-grid">
              <div className="field"><label htmlFor="reg-name">Full name *</label><input id="reg-name" className="input" value={f.full_name} onChange={set("full_name")} required /></div>
              <div className="field"><label htmlFor="reg-email">Email *</label><input id="reg-email" className="input" type="email" value={f.email} onChange={set("email")} required /></div>
              <div className="field"><label htmlFor="reg-mobile">Mobile *</label><input id="reg-mobile" className="input" type="tel" inputMode="numeric" pattern="\d{10}" placeholder="10-digit number" value={f.mobile} onChange={(e) => setF({ ...f, mobile: digits(e.target.value) })} required /></div>
              <div className="field"><label htmlFor="reg-college">College *</label><input id="reg-college" className="input" value={f.college} onChange={set("college")} required /></div>
              <div className="field"><label htmlFor="reg-dept">Department *</label><input id="reg-dept" className="input" value={f.department} onChange={set("department")} placeholder="For example, CSE" required /></div>
              <div className="field"><label htmlFor="reg-year">Year of study *</label><input id="reg-year" className="input" value={f.year_of_study} onChange={set("year_of_study")} placeholder="For example, 3rd year" required /></div>
              <div className="field" style={{ gridColumn: "1 / -1" }}><label htmlFor="reg-regno">College registration number *</label><input id="reg-regno" className="input" value={f.registration_number} onChange={set("registration_number")} placeholder="Roll number on your college ID" required /></div>
            </div>
            {leader && members.map((m, i) => (
              <div key={m.key} role="group" aria-labelledby={`reg-m${i}-title`}>
                <div className="row reg-part"><h3 id={`reg-m${i}-title`}>Member {i + 2}</h3><div className="spacer" />
                  {members.length > MIN_TEAM - 1 && <button type="button" className="btn btn-ghost" aria-label={`Remove member ${i + 2}`} onClick={() => setMembers(members.filter((_, j) => j !== i))}>Remove</button>}
                </div>
                <div className="grid reg-grid">
                  <div className="field"><label htmlFor={`reg-m${i}-name`}>Full name *</label><input id={`reg-m${i}-name`} className="input" value={m.full_name} onChange={(e) => setMember(i, "full_name", e.target.value)} autoComplete="off" required /></div>
                  <div className="field"><label htmlFor={`reg-m${i}-regno`}>College registration number *</label><input id={`reg-m${i}-regno`} className="input" value={m.registration_number} onChange={(e) => setMember(i, "registration_number", e.target.value)} autoComplete="off" required /></div>
                  <div className="field"><label htmlFor={`reg-m${i}-email`}>Email *</label><input id={`reg-m${i}-email`} className="input" type="email" value={m.email} onChange={(e) => setMember(i, "email", e.target.value)} autoComplete="off" required /></div>
                  <div className="field"><label htmlFor={`reg-m${i}-mobile`}>Mobile *</label><input id={`reg-m${i}-mobile`} className="input" type="tel" inputMode="numeric" pattern="\d{10}" placeholder="10-digit number" value={m.mobile} onChange={(e) => setMember(i, "mobile", digits(e.target.value))} autoComplete="off" required /></div>
                  <div className="field"><label htmlFor={`reg-m${i}-dept`}>Department *</label><input id={`reg-m${i}-dept`} className="input" value={m.department} onChange={(e) => setMember(i, "department", e.target.value)} placeholder="For example, CSE" autoComplete="off" required /></div>
                  <div className="field"><label htmlFor={`reg-m${i}-year`}>Year of study *</label><input id={`reg-m${i}-year`} className="input" value={m.year_of_study} onChange={(e) => setMember(i, "year_of_study", e.target.value)} placeholder="For example, 3rd year" autoComplete="off" required /></div>
                </div>
              </div>
            ))}
            {leader && members.length < MAX_TEAM - 1 && <button type="button" className="btn" style={{ marginTop: 16 }} onClick={() => setMembers([...members, newMember()])}>Add member {members.length + 2}</button>}
            <h3 className="reg-part">{leader ? "Team login" : "Your login"}</h3>
            {leader && <p className="hint">The whole team logs in with the leader's email and this password. Do not use a password you use anywhere else.</p>}
            <div className="field" style={{ marginTop: 16 }}>
              <label htmlFor="reg-password">Password *</label>
              <div className="row" style={{ gap: 8 }}>
                <input id="reg-password" className="input mono" type={show ? "text" : "password"} value={f.password} onChange={set("password")} autoComplete="new-password" aria-describedby="reg-pw-rules" required />
                <button type="button" className="btn btn-ghost" onClick={() => setShow(!show)} aria-label="Toggle password visibility">{show ? <EyeOff size={16} /> : <Eye size={16} />}</button>
              </div>
              <PasswordRules id="reg-pw-rules" pw={f.password} />
            </div>
            <div className="field"><label htmlFor="reg-confirm">Confirm password *</label><input id="reg-confirm" className="input mono" type={show ? "text" : "password"} value={confirm} onChange={(e) => setConfirm(e.target.value)} required /></div>
            {err && <p className="err" style={{ marginTop: 12 }}>{err}</p>}
            <button className="btn btn-primary" style={{ marginTop: 16, width: "100%" }} disabled={busy}>{busy ? "Registering…" : leader ? "Register team" : "Register"}</button>
            </>}
            <p className="hint" style={{ marginTop: 12 }}>Already registered? <a href="/login">Log in</a>.</p>
          </form>
        </div>
      </main>
      <Footer />
    </>
  );
}

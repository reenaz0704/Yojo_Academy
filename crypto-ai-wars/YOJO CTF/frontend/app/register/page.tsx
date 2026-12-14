"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Eye, EyeOff } from "lucide-react";
import KeyExchange from "@/components/KeyExchange";
import Nav from "@/components/Nav";
import Footer from "@/components/Footer";
import { api, ApiError } from "@/lib/api";

function strength(pw: string): { score: number; label: string } {
  let s = 0;
  if (pw.length >= 10) s++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) s++;
  if (/\d/.test(pw)) s++;
  if (/[^A-Za-z0-9]/.test(pw)) s++;
  return { score: s, label: ["Too weak", "Weak", "Fair", "Good", "Strong"][s] };
}

export default function Register() {
  const router = useRouter();
  const [f, setF] = useState({ full_name: "", email: "", password: "", mobile: "", college: "", department: "", year_of_study: "", registration_number: "" });
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const st = strength(f.password);
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    if (f.password !== confirm) { setErr("Passwords do not match."); return; }
    if (f.password.length < 10) { setErr("Password must be at least 10 characters."); return; }
    if (f.mobile && f.mobile.length !== 10) { setErr("Mobile number must be exactly 10 digits."); return; }
    setBusy(true);
    try {
      await api.post("/auth/register", f);
      router.push("/dashboard");
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : "Registration failed.");
    } finally { setBusy(false); }
  }

  return (
    <>
      <Nav />
      <main className="container" style={{ maxWidth: 640, paddingTop: 36, paddingBottom: 40 }}>
        <div className="card pad-lg">
          <KeyExchange />
          <h2>Create your competitor account</h2>
          <p className="hint">Yojo Solutions × Vignan — Crypto AI Wars</p>
          <form onSubmit={submit} style={{ marginTop: 16 }}>
            <div className="grid reg-grid">
              <div className="field"><label htmlFor="reg-name">Full name *</label><input id="reg-name" className="input" value={f.full_name} onChange={set("full_name")} required /></div>
              <div className="field"><label htmlFor="reg-email">Email *</label><input id="reg-email" className="input" type="email" value={f.email} onChange={set("email")} required /></div>
              <div className="field"><label htmlFor="reg-mobile">Mobile</label><input id="reg-mobile" className="input" type="tel" inputMode="numeric" pattern="\d{10}" placeholder="10-digit number" value={f.mobile} onChange={(e) => setF({ ...f, mobile: e.target.value.replace(/\D/g, "").slice(0, 10) })} /></div>
              <div className="field"><label htmlFor="reg-college">College</label><input id="reg-college" className="input" value={f.college} onChange={set("college")} /></div>
              <div className="field"><label htmlFor="reg-dept">Department</label><input id="reg-dept" className="input" value={f.department} onChange={set("department")} /></div>
              <div className="field"><label htmlFor="reg-year">Year of study</label><input id="reg-year" className="input" value={f.year_of_study} onChange={set("year_of_study")} /></div>
              <div className="field"><label htmlFor="reg-regno">Registration number</label><input id="reg-regno" className="input" value={f.registration_number} onChange={set("registration_number")} /></div>
            </div>
            <div className="field">
              <label htmlFor="reg-password">Password *</label>
              <div className="row" style={{ gap: 8 }}>
                <input id="reg-password" className="input mono" type={show ? "text" : "password"} value={f.password} onChange={set("password")} required />
                <button type="button" className="btn btn-ghost" onClick={() => setShow(!show)} aria-label="Toggle password visibility">{show ? <EyeOff size={16} /> : <Eye size={16} />}</button>
              </div>
              {f.password && <div className="hint" style={{ marginTop: 4, color: st.score >= 3 ? "var(--success)" : st.score >= 2 ? "var(--warning)" : "var(--error)" }}>Strength: {st.label}</div>}
            </div>
            <div className="field"><label htmlFor="reg-confirm">Confirm password *</label><input id="reg-confirm" className="input mono" type={show ? "text" : "password"} value={confirm} onChange={(e) => setConfirm(e.target.value)} required /></div>
            {err && <p className="err" style={{ marginTop: 12 }}>{err}</p>}
            <button className="btn btn-primary" style={{ marginTop: 16, width: "100%" }} disabled={busy}>{busy ? "Creating…" : "Register"}</button>
            <p className="hint" style={{ marginTop: 12 }}>Already registered? <a href="/login">Log in</a>.</p>
          </form>
        </div>
      </main>
      <Footer />
    </>
  );
}

"use client";
import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Nav from "@/components/Nav";
import Footer from "@/components/Footer";
import PasswordRules from "@/components/PasswordRules";
import { api, ApiError } from "@/lib/api";
import { passwordProblem } from "@/lib/password";

function ResetInner() {
  const router = useRouter();
  const token = useSearchParams().get("token") ?? "";
  const [pw, setPw] = useState("");
  const [confirm, setConfirm] = useState("");
  const [err, setErr] = useState("");
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setErr("");
    const weak = passwordProblem(pw);
    if (weak) { setErr(weak); return; }
    if (pw !== confirm) { setErr("Passwords do not match."); return; }
    setBusy(true);
    try { await api.post("/auth/reset-password", { token, new_password: pw }); setDone(true); setTimeout(() => router.push("/login"), 1800); }
    catch (e) { setErr(e instanceof ApiError ? e.message : "Reset failed."); }
    finally { setBusy(false); }
  }

  return (
    <main className="container" style={{ maxWidth: 440, paddingTop: 48, paddingBottom: 48 }}>
      <div className="card pad-lg">
        <h2>Choose a new password</h2>
        {done ? <p className="ok">Password reset. Redirecting to login…</p> : (
          <form onSubmit={submit}>
            <div className="field"><label htmlFor="rp-pw">New password</label><input id="rp-pw" className="input mono" type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" aria-describedby="rp-rules" required /><PasswordRules id="rp-rules" pw={pw} /></div>
            <div className="field"><label htmlFor="rp-confirm">Confirm password</label><input id="rp-confirm" className="input mono" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required /></div>
            {err && <p className="err" style={{ marginTop: 10 }}>{err}</p>}
            <button className="btn btn-primary" style={{ marginTop: 14, width: "100%" }} disabled={busy || !token}>{busy ? "Resetting…" : "Reset password"}</button>
          </form>
        )}
      </div>
    </main>
  );
}

export default function ResetPassword() {
  return (<><Nav /><Suspense fallback={<main className="container" style={{ paddingTop: 48 }}><div className="skeleton" style={{ height: 160 }} /></main>}><ResetInner /></Suspense><Footer /></>);
}

"use client";
import { useState } from "react";
import Nav from "@/components/Nav";
import Footer from "@/components/Footer";
import { api } from "@/lib/api";

export default function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true);
    try { await api.post("/auth/forgot-password", { email }); } catch {}
    setSent(true); setBusy(false);
  }

  return (
    <>
      <Nav />
      <main className="container" style={{ maxWidth: 440, paddingTop: 48, paddingBottom: 48 }}>
        <div className="card pad-lg">
          <h2>Reset your password</h2>
          {sent ? (
            <p className="ok">If an account exists for that email, a reset link has been sent. Check your inbox (and spam).</p>
          ) : (
            <form onSubmit={submit}>
              <div className="field"><label htmlFor="fp-email">Email</label><input id="fp-email" className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></div>
              <button className="btn btn-primary" style={{ marginTop: 14, width: "100%" }} disabled={busy}>{busy ? "Sending…" : "Send reset link"}</button>
              <p className="hint" style={{ marginTop: 12 }}><a href="/login">Back to login</a></p>
            </form>
          )}
        </div>
      </main>
      <Footer />
    </>
  );
}

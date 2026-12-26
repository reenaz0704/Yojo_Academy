"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Eye, EyeOff } from "lucide-react";
import KeyExchange from "@/components/KeyExchange";
import Nav from "@/components/Nav";
import Footer from "@/components/Footer";
import { api, ApiError } from "@/lib/api";
import { homeFor, useGuestOnly } from "@/lib/useGuestOnly";

export default function Login() {
  const router = useRouter();
  const guest = useGuestOnly();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr(""); setBusy(true);
    try {
      const me = await api.post<{ role: string }>("/auth/login", { email, password });
      router.push(homeFor(me));
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : "Login failed.");
    } finally { setBusy(false); }
  }

  if (!guest) return (<><Nav /><main className="container" style={{ maxWidth: 440, paddingTop: 48, paddingBottom: 48 }} aria-busy="true"><div className="skeleton" style={{ height: 320 }} /></main><Footer /></>);

  return (
    <>
      <Nav />
      <main className="container" style={{ maxWidth: 440, paddingTop: 48, paddingBottom: 48 }}>
        <div className="card pad-lg">
          <KeyExchange />
          <h2>Log in</h2>
          <form onSubmit={submit} style={{ marginTop: 16 }}>
            <div className="field"><label htmlFor="login-email">Email</label><input id="login-email" className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></div>
            <div className="field"><label htmlFor="login-password">Password</label>
              <div className="row" style={{ gap: 8 }}>
                <input id="login-password" className="input mono" type={show ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)} required />
                <button type="button" className="btn btn-ghost" onClick={() => setShow(!show)} aria-label="Toggle password visibility">{show ? <EyeOff size={16} /> : <Eye size={16} />}</button>
              </div>
            </div>
            {err && <p className="err" style={{ marginTop: 12 }}>{err}</p>}
            <button className="btn btn-primary" style={{ marginTop: 16, width: "100%" }} disabled={busy}>{busy ? "Signing in…" : "Log in"}</button>
            <p className="hint" style={{ marginTop: 12 }}>No account? <a href="/register">Register</a>. · <a href="/forgot-password">Forgot password?</a></p>
          </form>
        </div>
      </main>
      <Footer />
    </>
  );
}

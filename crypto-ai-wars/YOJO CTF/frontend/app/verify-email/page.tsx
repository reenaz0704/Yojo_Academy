"use client";
import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import Nav from "@/components/Nav";
import Footer from "@/components/Footer";
import { api, ApiError } from "@/lib/api";

function VerifyInner() {
  const token = useSearchParams().get("token") ?? "";
  const [state, setState] = useState<"working" | "ok" | "fail">("working");
  useEffect(() => {
    if (!token) { setState("fail"); return; }
    api.post("/auth/verify-email", { token }).then(() => setState("ok")).catch(() => setState("fail"));
  }, [token]);
  return (
    <main className="container" style={{ maxWidth: 480, paddingTop: 48, paddingBottom: 48 }}>
      <div className="card pad-lg">
        <h2>Email verification</h2>
        {state === "working" && <p className="hint">Verifying…</p>}
        {state === "ok" && <p className="ok">Your email is verified. You can now compete. <a href="/dashboard">Go to dashboard</a>.</p>}
        {state === "fail" && <p className="err">This verification link is invalid or has expired. Request a new one from <a href="/login">login</a>.</p>}
      </div>
    </main>
  );
}

export default function VerifyEmail() {
  return (<><Nav /><Suspense fallback={<main className="container" style={{ paddingTop: 48 }}><div className="skeleton" style={{ height: 120 }} /></main>}><VerifyInner /></Suspense><Footer /></>);
}

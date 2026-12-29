"use client";
// The player's certificates, to come back to later. The first time they appear right after the feedback form.
import { useEffect, useState } from "react";
import Link from "next/link";
import Nav from "@/components/Nav";
import Footer from "@/components/Footer";
import Certificates from "@/components/Certificates";
import type { Cert } from "@/components/Certificate";
import { api, ApiError } from "@/lib/api";

export default function CertificatePage() {
  const [people, setPeople] = useState<Partial<Cert>[] | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    api.get<{ people: Partial<Cert>[] }>("/feedback").then((r) => setPeople(r.people)).catch((e) => setErr(e instanceof ApiError && e.status === 401 ? "login" : "Could not load your certificate. Please refresh the page."));
  }, []);
  return (
    <>
      <Nav />
      <main className="container" style={{ paddingTop: 28, paddingBottom: 40 }}>
        <header className="page-head"><div className="kicker">// CRYPTO AI WARS</div><h1 className="page-title">Certificate</h1></header>
        {err === "login" ? <div className="card pad-lg"><p>Please log in to see your certificate.</p><Link href="/login" className="btn btn-primary">Login</Link></div>
          : err ? <p className="err" role="alert">{err}</p>
          : !people ? <div className="skeleton" style={{ height: 320 }} />
          : people.some((p) => p.certificate) ? <Certificates list={people} />
          : <div className="card pad-lg"><p style={{ margin: 0 }}>Your participation certificate opens after you end the CTF and send the feedback form.</p></div>}
      </main>
      <Footer />
    </>
  );
}

"use client";
// The participation certificates of everyone on this login who has sent the feedback form.
import { useRef, useState } from "react";
import Certificate, { type Cert } from "@/components/Certificate";
import { certificatePdf } from "@/lib/certificatePdf";
import "./certificate.css";

function One({ c }: { c: Cert }) {
  const sheet = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"" | "busy" | "failed">("");
  async function save() {
    setState("busy");
    try { await certificatePdf(sheet.current!.querySelector("svg")!, `Crypto AI Wars certificate - ${c.full_name}.pdf`); setState(""); }
    catch { setState("failed"); }
  }
  return (
    <section className="cert-one">
      <div ref={sheet} className="cert-sheet"><Certificate c={c} /></div>
      <button type="button" className="btn btn-primary" disabled={state === "busy"} onClick={save}>{state === "busy" ? "Preparing…" : `Download certificate for ${c.full_name}`}</button>
      {state === "failed" && <p className="err" role="alert">Could not make the file. Please try again, or use another browser.</p>}
    </section>
  );
}

export default function Certificates({ list }: { list: Partial<Cert>[] }) {
  return <>{list.filter((c): c is Cert => !!c.certificate).map((c) => <One key={c.certificate} c={c} />)}</>;
}

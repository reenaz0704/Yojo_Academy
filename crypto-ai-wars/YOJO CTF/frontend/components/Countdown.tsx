"use client";
import { useEffect, useState } from "react";

// Server-authoritative countdown: we anchor to the server clock skew so the
// displayed time matches the backend, never the (possibly wrong) browser clock.
export default function Countdown({ target, serverNow, label }: { target: string | null; serverNow: string; label: string }) {
  const [left, setLeft] = useState<number | null>(null);

  useEffect(() => {
    if (!target) { setLeft(null); return; }
    const skew = Date.now() - new Date(serverNow).getTime();
    const end = new Date(target).getTime();
    const tick = () => setLeft(Math.max(0, Math.floor((end - (Date.now() - skew)) / 1000)));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [target, serverNow]);

  if (left === null) return null;
  const d = Math.floor(left / 86400);
  const h = String(Math.floor((left % 86400) / 3600)).padStart(2, "0");
  const m = String(Math.floor((left % 3600) / 60)).padStart(2, "0");
  const s = String(left % 60).padStart(2, "0");
  return (
    <div className="card" style={{ display: "inline-block", padding: "12px 18px" }}>
      <div className="l" style={{ fontSize: 12, color: "var(--text-dim)", textTransform: "uppercase", letterSpacing: ".06em" }}>{label}</div>
      <div className="mono" style={{ fontSize: 26, fontWeight: 700 }}>{d > 0 ? `${d}d ` : ""}{h}:{m}:<span key={s} className="cd-tick">{s}</span></div>
    </div>
  );
}

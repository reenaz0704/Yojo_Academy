"use client";
// Owner, 29 Dec: when the CTF is over, nobody can skip the feedback form.
// Time is up for everyone: a notice with the End CTF button covers every page. A player who ended early goes straight to the form.
// A team shares one login: every device stays on the form until every member has sent theirs (owner, 29 Dec).
import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Flag } from "lucide-react";
import { api } from "@/lib/api";

export type Due = "time" | "own" | null;
const CHECK_MS = 30_000;
const FREE = /^\/(feedback|admin|projector|login|register|forgot|reset)/;

export default function FeedbackGate() {
  const path = usePathname() || "/";
  const router = useRouter();
  const box = useRef<HTMLDialogElement>(null);
  const [timeUp, setTimeUp] = useState(false);

  useEffect(() => {
    setTimeUp(false);
    if (FREE.test(path)) return;
    let live = true;
    const check = () => {
      if (document.hidden || !document.cookie.includes("caw_csrf=")) return; // not looking, or not logged in
      api.get<{ due: Due; begun: boolean }>("/feedback/due").then((r) => {
        if (!live) return;
        const straight = !!r.due && (r.due === "own" || r.begun); // the notice was already answered
        setTimeUp(!!r.due && !straight);
        if (straight) router.replace("/feedback");
      }).catch(() => { /* logged out, or the server is busy: ask again later */ });
    };
    check();
    const timer = setInterval(check, CHECK_MS + Math.random() * 5000);
    document.addEventListener("visibilitychange", check);
    return () => { live = false; clearInterval(timer); document.removeEventListener("visibilitychange", check); };
  }, [path, router]);

  useEffect(() => { if (timeUp) box.current?.showModal(); }, [timeUp]);
  if (!timeUp) return null;
  return (
    // Escape must not close it.
    <dialog ref={box} className="card pad-lg locked-notice" aria-labelledby="time-up" onCancel={(e) => e.preventDefault()} onClose={() => box.current?.showModal()}>
      <Flag size={30} color="var(--accent)" />
      <h2 id="time-up">The CTF is over</h2>
      <p>Your challenges are submitted and your score is saved. Click End CTF, fill in the feedback form and get your certificate.</p>
      <div className="row-wrap"><button type="button" className="btn btn-primary" onClick={() => router.push("/feedback")}>End CTF</button></div>
    </dialog>
  );
}

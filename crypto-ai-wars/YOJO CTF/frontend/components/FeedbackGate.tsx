"use client";
// Owner, 29 Dec: when the CTF is over, nobody can skip the feedback form.
// Time is up for everyone: a notice with the End CTF button covers every page. A player who ended early goes straight to the form.
// It lets this device go once a form was sent from it; a team shares one login, so each member is asked on their own device.
import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Flag } from "lucide-react";
import { api } from "@/lib/api";

export type Due = "time" | "own" | null;
const CHECK_MS = 30_000;
const FREE = /^\/(feedback|admin|projector|login|register|forgot|reset)/;
const sentKey = (account: number) => `caw-feedback-${account}`;
export const markSent = (account: number) => { try { localStorage.setItem(sentKey(account), "1"); } catch { /* private mode */ } };
const wasSent = (account: number) => { try { return !!localStorage.getItem(sentKey(account)); } catch { return false; } };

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
      api.get<{ account: number; due: Due }>("/feedback/due").then((r) => {
        if (!live) return;
        const due = wasSent(r.account) ? null : r.due;
        setTimeUp(due === "time");
        if (due === "own") router.replace("/feedback");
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
      <p>Your challenges are submitted and your score is saved. Click End CTF, then fill in the feedback form.</p>
      <div className="row-wrap"><button type="button" className="btn btn-primary" onClick={() => router.push("/feedback")}>End CTF</button></div>
    </dialog>
  );
}

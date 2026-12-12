"use client";
import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import OrganizerBranding from "./OrganizerBranding";

// "Digital Alliance" — clean cinematic brand-collaboration reveal.
// ≤5s, plays once per browser session, pure CSS (no libraries, no audio).
// Skip button + Escape, reduced-motion aware, focus-managed, timers cleaned up.
// Mounted only on the public landing page — never over an active competition.
// Replayable via the window event "caw:replay-intro" (landing "Replay intro").
const SESSION_KEY = "caw-intro-played";
const TITLE = "CRYPTO AI WARS";

// Deterministic particles (computed once) so SSR and client markup match.
// Each converges from an outer point toward centre, then fades — "particle fusion".
const PARTICLES = Array.from({ length: 18 }, (_, i) => {
  const a = (i / 18) * Math.PI * 2 + (i % 2 ? 0.2 : 0);
  const d = 160 + (i % 5) * 44; // 160..336px out
  return {
    x: `${Math.round(Math.cos(a) * d)}px`,
    y: `${Math.round(Math.sin(a) * d)}px`,
    delay: `${((i * 0.17) % 3).toFixed(2)}s`,
    dur: `${(2.8 + (i % 3) * 0.5).toFixed(2)}s`,
  };
});

export default function EntryAnimation() {
  const [show, setShow] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const timers = useRef<number[]>([]);
  const skipRef = useRef<HTMLButtonElement>(null);

  const clearTimers = () => { timers.current.forEach(clearTimeout); timers.current = []; };

  const finish = useCallback(() => {
    setLeaving(true);
    timers.current.push(window.setTimeout(() => { setShow(false); setLeaving(false); }, 500));
  }, []);

  const start = useCallback(() => {
    let reduced = false;
    try { reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch {}
    clearTimers();
    setLeaving(false);
    setShow(true);
    // Reduced motion: hold the static composition briefly, then dismiss.
    const total = reduced ? 1300 : 4600;
    timers.current.push(window.setTimeout(() => finish(), total));
  }, [finish]);

  useEffect(() => {
    let played = true;
    try { played = sessionStorage.getItem(SESSION_KEY) === "1"; } catch {}
    if (!played) {
      try { sessionStorage.setItem(SESSION_KEY, "1"); } catch {}
      start();
    }
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") finish(); };
    const onReplay = () => start();
    window.addEventListener("keydown", onKey);
    window.addEventListener("caw:replay-intro", onReplay);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("caw:replay-intro", onReplay);
      clearTimers();
    };
  }, [start, finish]);

  // Move focus to Skip so keyboard users can dismiss immediately.
  useEffect(() => { if (show) skipRef.current?.focus(); }, [show]);

  if (!show) return null;

  // Title revealed letter-by-letter; "AI" highlighted in electric blue.
  let n = 0;
  const words = TITLE.split(" ");
  return (
    <div className={`intro${leaving ? " intro-leave" : ""}`} role="dialog" aria-modal="true" aria-label="Crypto AI Wars intro">
      <div className="intro-init" aria-hidden="true">INITIALIZING SECURE SESSION</div>
      <div className="intro-ripple" aria-hidden="true"><span /><span /><span /></div>
      <div className="intro-rings" aria-hidden="true"><span className="r1" /><span className="r2" /></div>
      <div className="intro-particles" aria-hidden="true">
        {PARTICLES.map((p, i) => (
          <span key={i} style={{ ["--x" as any]: p.x, ["--y" as any]: p.y, ["--pd" as any]: p.delay, ["--du" as any]: p.dur }} />
        ))}
      </div>
      <div className="intro-stage">
        <OrganizerBranding animated />
        <p className="intro-collab">YOJO SOLUTIONS <span className="x">×</span> VIGNAN</p>
        <h1 className="intro-title" aria-label={TITLE}>
          {words.map((word, wi) => (
            <Fragment key={wi}>
              <span className={`intro-word${word === "AI" ? " ai" : ""}`}>
                {word.split("").map((ch) => {
                  const delay = 1.8 + n++ * 0.07;
                  return <span key={delay} className="intro-letter" style={{ animationDelay: `${delay}s` }} aria-hidden="true">{ch}</span>;
                })}
              </span>
              {wi < words.length - 1 ? " " : null}
            </Fragment>
          ))}
        </h1>
        <p className="intro-sub">Intelligent Threat Detection &amp; Cryptography Challenge</p>
        <p className="intro-tag">HUNT THE THREAT · BREAK THE CIPHER · CAPTURE THE FLAG</p>
      </div>
      <div className="intro-progress" aria-hidden="true"><span /></div>
      <button ref={skipRef} className="intro-skip" onClick={finish}>Skip intro (Esc)</button>
    </div>
  );
}

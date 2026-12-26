"use client";
// Yojo Solutions banners (owner, 26 Dec): after a minute with no mouse, touch, key or scroll, a banner pops up.
// They change every 5 seconds while it is open, and the next pop-up starts with the banner after the last one shown.
// Never on the projector, the admin page or the challenge pages, and never while someone is filling in a form.
import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import "./IdleBanners.css";

const IDLE_MS = 60_000;
const SLIDE_MS = 5_000;
const QUIET = /^\/(projector|admin|challenges)(\/|$)/;
const BANNERS = [
  { img: "career-soft-skills", title: "Career & Soft Skills Readiness", caption: "Build the professional skills that make you job-ready.", href: "https://yojoacademy.com/#training", label: "Explore training" },
  { img: "student-to-professional", title: "From Student to Cybersecurity Professional", caption: "Build your future-ready IT career with us.", href: "https://yojoacademy.com/#training", label: "Explore training" },
  { img: "cyber-security-internship", title: "Cyber Security Internship", caption: "Hands-on labs, VAPT, SOC operations and real-time projects.", href: "https://yojoacademy.com/#internships", label: "Explore internships" },
  { img: "internship-programs-2026", title: "Internship Programs for Students & Graduates", caption: "Cyber Security and AI/ML. Job-oriented programs also available.", href: "https://yojoacademy.com/#internships", label: "Explore internships" },
  { img: "placements-1016", title: "1016+ Placements", caption: "Your trusted path to a successful IT career.", href: "https://yojoacademy.com/#placements", label: "See placements" },
  { img: "ai-ml-internship", title: "AI / ML Internship Program", caption: "For students and graduates. Build real-world AI projects.", href: "https://yojoacademy.com/#internships", label: "Explore internships" },
];
const EVENTS = ["pointermove", "pointerdown", "keydown", "wheel", "touchstart", "scroll"] as const;

export default function IdleBanners() {
  const path = usePathname() || "/";
  const [shown, setShown] = useState<number | null>(null);
  const [paused, setPaused] = useState(false);
  const open = shown !== null;
  const next = useRef(0);
  const closeBtn = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => setShown(null), []);

  useEffect(() => { setShown(null); }, [path]);

  useEffect(() => {
    if (QUIET.test(path) || open) return;
    let timer: ReturnType<typeof setTimeout>;
    const arm = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const busy = document.hidden || document.activeElement?.matches("input, textarea, select") || document.querySelector('dialog[open], [aria-modal="true"]');
        if (busy) return arm();
        setShown(next.current % BANNERS.length);
      }, IDLE_MS);
    };
    EVENTS.forEach((e) => addEventListener(e, arm, { passive: true }));
    arm();
    return () => { clearTimeout(timer); EVENTS.forEach((e) => removeEventListener(e, arm)); };
  }, [path, open]);

  // Every pop-up starts moving, unless the visitor asked their device for less motion.
  useEffect(() => { if (open) setPaused(window.matchMedia("(prefers-reduced-motion: reduce)").matches); }, [open]);

  useEffect(() => {
    if (shown === null) return;
    next.current = shown + 1;
    new Image().src = `/adverts/${BANNERS[next.current % BANNERS.length].img}.webp`; // ready before its turn
    if (paused) return;
    const t = setInterval(() => { if (!document.hidden) setShown((shown + 1) % BANNERS.length); }, SLIDE_MS);
    return () => clearInterval(t);
  }, [shown, paused]);

  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    closeBtn.current?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    addEventListener("keydown", key);
    return () => { removeEventListener("keydown", key); prev?.focus?.(); };
  }, [open, close]);

  if (shown === null || QUIET.test(path)) return null;
  const b = BANNERS[shown];
  return (
    <div className="idle-ad" role="dialog" aria-modal="true" aria-label={b.title} onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div className="idle-ad-box">
        <button ref={closeBtn} type="button" className="idle-ad-x" aria-label="Close" onClick={close}>&times;</button>
        <a href={b.href} target="_blank" rel="noopener noreferrer" onClick={close}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img key={b.img} src={`/adverts/${b.img}.webp`} alt={b.title} width={1600} height={900} />
        </a>
        <div className="idle-ad-foot">
          <div><b>{b.title}</b><small>{b.caption}</small></div>
          <a className="idle-ad-go" href={b.href} target="_blank" rel="noopener noreferrer" onClick={close}>{b.label}</a>
        </div>
        <div className="idle-ad-nav">
          {BANNERS.map((x, i) => (
            <button key={x.img} type="button" aria-label={`Show ${x.title}`} aria-current={i === shown || undefined} onClick={() => setShown(i)}><i /></button>
          ))}
          <button type="button" aria-label={paused ? "Play banners" : "Pause banners"} onClick={() => setPaused(!paused)}>{paused ? "\u25B6" : "\u275A\u275A"}</button>
        </div>
      </div>
    </div>
  );
}

"use client";
// Yojo Solutions banners (owner, 26 Dec): a banner pops up when the site opens (once per browser session,
// after the intro) and again after 30 seconds with no mouse, touch, key or scroll.
// They change every 5 seconds while it is open, and the next pop-up starts with the banner after the last one shown.
// If a browser extension hides the picture, or it does not load, the banner is shown as text. Names here avoid words
// like "advert", which ad blockers look for.
// Never on the projector, the admin page, the challenge pages, the path quiz or the feedback form, and never while someone is filling in a form.
import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import "./IdleBanners.css";

const IDLE_MS = 30_000;
const OPEN_MS = 2_000;
const SEEN = "caw-banner-opened";
const SLIDE_MS = 5_000;
const QUIET = /^\/(projector|admin|challenges|path-quiz|feedback)(\/|$)/;
const BANNERS = [
  { img: "career-soft-skills", title: "Career & Soft Skills Readiness", caption: "Build the professional skills that make you job-ready.", href: "https://yojoacademy.com/#training", label: "Explore training" },
  { img: "student-to-professional", title: "From Student to Cybersecurity Professional", caption: "Build your future-ready IT career with us.", href: "https://yojoacademy.com/#training", label: "Explore training" },
  { img: "cyber-security-internship", title: "Cyber Security Internship", caption: "Hands-on labs, VAPT, SOC operations and real-time projects.", href: "https://yojoacademy.com/#internships", label: "Explore internships" },
  { img: "internship-programs-2026", title: "Internship Programs for Students & Graduates", caption: "Cyber Security and AI/ML. Job-oriented programs also available.", href: "https://yojoacademy.com/#internships", label: "Explore internships" },
  { img: "placements-1016", title: "1016+ Placements", caption: "Your trusted path to a successful IT career.", href: "https://yojoacademy.com/#placements", label: "See placements" },
  { img: "ai-ml-internship", title: "AI / ML Internship Program", caption: "For students and graduates. Build real-world AI projects.", href: "https://yojoacademy.com/#internships", label: "Explore internships" },
];
const EVENTS = ["pointermove", "pointerdown", "keydown", "wheel", "touchstart", "scroll"] as const;

const inField = () => !!document.activeElement?.matches("input, textarea, select");
const dialogOpen = () => !!document.querySelector('dialog[open], [aria-modal="true"]');

export default function IdleBanners() {
  const path = usePathname() || "/";
  const [shown, setShown] = useState<number | null>(null);
  const [paused, setPaused] = useState(false);
  const [noPicture, setNoPicture] = useState(false);
  const picture = useRef<HTMLImageElement>(null);
  const open = shown !== null;
  const next = useRef(0);
  const closeBtn = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => setShown(null), []);

  useEffect(() => { setShown(null); }, [path]);

  // When the site opens: once per browser session, as soon as the intro is over. Not if a form is being filled in.
  useEffect(() => {
    if (QUIET.test(path)) return;
    try { if (sessionStorage.getItem(SEEN)) return; } catch { return; }
    let timer: ReturnType<typeof setTimeout>;
    const tryOpen = () => {
      if (inField()) return;
      if (document.hidden || dialogOpen()) { timer = setTimeout(tryOpen, 1000); return; }
      try { sessionStorage.setItem(SEEN, "1"); } catch { /* private mode */ }
      setShown(next.current % BANNERS.length);
    };
    timer = setTimeout(tryOpen, OPEN_MS);
    return () => clearTimeout(timer);
  }, [path]);

  useEffect(() => {
    if (QUIET.test(path) || open) return;
    let timer: ReturnType<typeof setTimeout>;
    const arm = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (document.hidden || inField() || dialogOpen()) return arm();
        setShown(next.current % BANNERS.length);
      }, IDLE_MS);
    };
    EVENTS.forEach((e) => addEventListener(e, arm, { passive: true }));
    arm();
    return () => { clearTimeout(timer); EVENTS.forEach((e) => removeEventListener(e, arm)); };
  }, [path, open]);

  // Every pop-up starts moving, unless the visitor asked their device for less motion.
  useEffect(() => { if (open) setPaused(window.matchMedia("(prefers-reduced-motion: reduce)").matches); }, [open]);

  // A loading picture already takes up its space, so no height means something has hidden it.
  useEffect(() => {
    setNoPicture(false);
    if (shown === null) return;
    const look = () => { if (picture.current && picture.current.offsetHeight < 40) setNoPicture(true); };
    const timers = [50, 600, 2000].map((ms) => setTimeout(look, ms));
    return () => timers.forEach(clearTimeout);
  }, [shown]);

  useEffect(() => {
    if (shown === null) return;
    next.current = shown + 1;
    new Image().src = `/slides/${BANNERS[next.current % BANNERS.length].img}.webp`; // ready before its turn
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
    <div className="yojo-slide" role="dialog" aria-modal="true" aria-label={b.title} onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div className={noPicture ? "yojo-slide-box yojo-slide-text" : "yojo-slide-box"}>
        <button ref={closeBtn} type="button" className="yojo-slide-x" aria-label="Close" onClick={close}>&times;</button>
        <a href={b.href} target="_blank" rel="noopener noreferrer" onClick={close}>
          {noPicture
            ? <span className="yojo-slide-title">{b.title}</span>
            // eslint-disable-next-line @next/next/no-img-element
            : <img key={b.img} ref={picture} onError={() => setNoPicture(true)} src={`/slides/${b.img}.webp`} alt={b.title} width={1600} height={900} />}
        </a>
        <div className="yojo-slide-foot">
          <div>{!noPicture && <b>{b.title}</b>}<small>{b.caption}</small></div>
          <a className="yojo-slide-go" href={b.href} target="_blank" rel="noopener noreferrer" onClick={close}>{b.label}</a>
        </div>
        <div className="yojo-slide-nav">
          {BANNERS.map((x, i) => (
            <button key={x.img} type="button" aria-label={`Show ${x.title}`} aria-current={i === shown || undefined} onClick={() => setShown(i)}><i /></button>
          ))}
          <button type="button" aria-label={paused ? "Play banners" : "Pause banners"} onClick={() => setPaused(!paused)}>{paused ? "\u25B6" : "\u275A\u275A"}</button>
        </div>
      </div>
    </div>
  );
}

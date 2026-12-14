"use client";
// Text that "decrypts" into place: random cipher glyphs settle left to right. Replays on hover. Plain text for screen readers.
import { useCallback, useEffect, useRef, useState } from "react";

const POOL = "ABCDEF0123456789#$%&@λΣΩ<>/\\";

export default function Decrypt({ text, ms = 900, className }: { text: string; ms?: number; className?: string }) {
  const [out, setOut] = useState(text);
  const raf = useRef(0);
  const run = useCallback(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { setOut(text); return; }
    cancelAnimationFrame(raf.current);
    const t0 = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - t0) / ms), fixed = Math.floor(p * text.length);
      setOut(text.split("").map((ch, i) => (i < fixed || ch === " " ? ch : POOL[(Math.random() * POOL.length) | 0])).join(""));
      if (p < 1) raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
  }, [text, ms]);
  useEffect(() => { run(); return () => cancelAnimationFrame(raf.current); }, [run]);
  return (
    <span className={className} onMouseEnter={run} aria-label={text}>
      <span aria-hidden="true">{out}</span>
    </span>
  );
}

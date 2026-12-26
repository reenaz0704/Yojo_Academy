"use client";
// One global listener: cards follow the pointer (3D tilt + lime spotlight via --mx/--my/--rx/--ry). Touch and reduced motion: off.
import { useEffect } from "react";

export default function Interactions() {
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce), (hover: none)").matches) return;
    let cur: HTMLElement | null = null;
    const reset = (el: HTMLElement) => { el.style.removeProperty("--rx"); el.style.removeProperty("--ry"); };
    const move = (e: PointerEvent) => {
      const el = (e.target as HTMLElement)?.closest?.(".card-hover, .card") as HTMLElement | null;
      if (cur && cur !== el) reset(cur);
      cur = el; if (!el) return;
      const b = el.getBoundingClientRect(), x = (e.clientX - b.left) / b.width, y = (e.clientY - b.top) / b.height;
      el.style.setProperty("--mx", `${x * 100}%`); el.style.setProperty("--my", `${y * 100}%`);
      if (el.classList.contains("card-hover")) { el.style.setProperty("--rx", `${(0.5 - y) * 7}deg`); el.style.setProperty("--ry", `${(x - 0.5) * 9}deg`); }
    };
    addEventListener("pointermove", move, { passive: true });
    return () => removeEventListener("pointermove", move);
  }, []);
  return null;
}

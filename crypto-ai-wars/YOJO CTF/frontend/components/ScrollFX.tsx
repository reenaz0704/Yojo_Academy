"use client";
// Interactive scrolling for every page: [data-sr] elements rise in when they enter view, [data-speed] layers drift
// (parallax), sections expose --p (0..1 scroll progress through them), and a lime progress bar tracks the page.
import { useEffect } from "react";
import { usePathname } from "next/navigation";

export default function ScrollFX() {
  const path = usePathname();
  useEffect(() => {
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }),
      { rootMargin: "0px 0px -12% 0px", threshold: 0.08 });
    const scan = () => document.querySelectorAll("[data-sr]:not(.in)").forEach((el) => (still ? el.classList.add("in") : io.observe(el)));
    scan();
    const mo = new MutationObserver(scan); mo.observe(document.body, { childList: true, subtree: true });
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const h = document.documentElement, max = h.scrollHeight - innerHeight;
        h.style.setProperty("--scroll", String(max > 0 ? scrollY / max : 0));
        if (still) return;
        document.querySelectorAll<HTMLElement>("[data-speed]").forEach((el) => {
          el.style.transform = `translate3d(0, ${(scrollY * Number(el.dataset.speed)).toFixed(1)}px, 0)`;
        });
        document.querySelectorAll<HTMLElement>("[data-progress]").forEach((el) => {
          const b = el.getBoundingClientRect();
          const p = Math.min(1, Math.max(0, (innerHeight - b.top) / (innerHeight + b.height * 0.6)));
          el.style.setProperty("--p", p.toFixed(3));
        });
      });
    };
    onScroll(); addEventListener("scroll", onScroll, { passive: true }); addEventListener("resize", onScroll);
    return () => { io.disconnect(); mo.disconnect(); removeEventListener("scroll", onScroll); removeEventListener("resize", onScroll); };
  }, [path]);
  return <div className="scroll-bar" aria-hidden="true" />;
}

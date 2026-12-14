"use client";
// Site-wide backdrop: slow columns of hex / base64 cipher text in toxic lime. 24 fps, paused when the tab is hidden; off with reduced motion.
import { useEffect, useRef } from "react";

const CHARS = "0123456789ABCDEF0123456789abcdef+/=λΣΩ#";

export default function CipherRain() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current; if (!c) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const g = c.getContext("2d"); if (!g) return;
    const fs = 15; let cols = 0, drops: number[] = [], speed: number[] = [];
    const size = () => {
      const dpr = Math.min(window.devicePixelRatio, 1.5);
      c.width = innerWidth * dpr; c.height = innerHeight * dpr; c.style.width = innerWidth + "px"; c.style.height = innerHeight + "px";
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      cols = Math.ceil(innerWidth / fs);
      drops = Array.from({ length: cols }, () => Math.random() * -60);
      speed = Array.from({ length: cols }, () => 0.25 + Math.random() * 0.55);
    };
    size(); addEventListener("resize", size);
    let raf = 0, last = 0;
    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      if (document.hidden || now - last < 42) return; last = now;
      g.fillStyle = "rgba(2, 9, 6, 0.18)"; g.fillRect(0, 0, innerWidth, innerHeight);
      g.font = `500 ${fs}px "JetBrains Mono", monospace`;
      for (let i = 0; i < cols; i++) {
        const y = drops[i] * fs; if (y > 0) {
          const ch = CHARS[(Math.random() * CHARS.length) | 0];
          g.fillStyle = "rgba(241, 255, 213, 0.55)"; g.fillText(ch, i * fs, y);
          g.fillStyle = "rgba(131, 168, 45, 0.35)"; g.fillText(CHARS[(Math.random() * CHARS.length) | 0], i * fs, y - fs);
        }
        drops[i] += speed[i];
        if (y > innerHeight && Math.random() > 0.985) drops[i] = Math.random() * -20;
      }
    };
    raf = requestAnimationFrame(draw);
    return () => { cancelAnimationFrame(raf); removeEventListener("resize", size); };
  }, []);
  return <canvas ref={ref} className="cipher-rain" aria-hidden="true" />;
}

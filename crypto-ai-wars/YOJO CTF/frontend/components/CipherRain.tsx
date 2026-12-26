"use client";
// Site-wide backdrop: slow columns of hex / base64 cipher text in the theme colours. 24 fps, paused when the tab is hidden; off with reduced motion.
import { useEffect, useRef } from "react";
import { readPalette, useThemeName } from "@/lib/palette";

const CHARS = "0123456789ABCDEF0123456789abcdef+/=λΣΩ#";

export default function CipherRain() {
  const ref = useRef<HTMLCanvasElement>(null);
  const theme = useThemeName();
  useEffect(() => {
    const c = ref.current; if (!c || !theme) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const g = c.getContext("2d"); if (!g) return;
    const pal = readPalette();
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
      // fade the old characters out to transparent, so the page colour shows through in either theme
      g.globalCompositeOperation = "destination-out"; g.fillStyle = "rgba(0, 0, 0, 0.18)"; g.fillRect(0, 0, innerWidth, innerHeight);
      g.globalCompositeOperation = "source-over";
      g.font = `500 ${fs}px "JetBrains Mono", monospace`;
      for (let i = 0; i < cols; i++) {
        const y = drops[i] * fs; if (y > 0) {
          const ch = CHARS[(Math.random() * CHARS.length) | 0];
          g.globalAlpha = 0.6; g.fillStyle = pal.lime; g.fillText(ch, i * fs, y);
          g.globalAlpha = 0.4; g.fillStyle = pal.toxic; g.fillText(CHARS[(Math.random() * CHARS.length) | 0], i * fs, y - fs); g.globalAlpha = 1;
        }
        drops[i] += speed[i];
        if (y > innerHeight && Math.random() > 0.985) drops[i] = Math.random() * -20;
      }
    };
    raf = requestAnimationFrame(draw);
    return () => { cancelAnimationFrame(raf); removeEventListener("resize", size); };
  }, [theme]);
  return <canvas ref={ref} className="cipher-rain" aria-hidden="true" />;
}

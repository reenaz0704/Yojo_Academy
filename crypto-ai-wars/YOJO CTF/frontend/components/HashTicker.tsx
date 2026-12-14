"use client";
// Endless ticker of freshly "mined" hashes and cipher events.
import { useEffect, useState } from "react";
const EV = ["BLOCK SEALED", "SIG VERIFIED", "KEY EXCHANGED", "HASH CRACKED", "IOC FLAGGED", "NONCE FOUND", "MODEL INFERRED", "CIPHER BROKEN"];
const hex = (n: number) => Array.from({ length: n }, () => "0123456789abcdef"[(Math.random() * 16) | 0]).join("");
const item = () => `${EV[(Math.random() * EV.length) | 0]} · 0x${hex(16)}`;

export default function HashTicker() {
  const [items, setItems] = useState<string[]>(() => Array.from({ length: 12 }, (_, i) => `${EV[i % EV.length]} · 0x${"0".repeat(16)}`));
  useEffect(() => {
    setItems(Array.from({ length: 12 }, item));
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setInterval(() => setItems((xs) => [...xs.slice(1), item()]), 2400);
    return () => clearInterval(t);
  }, []);
  const row = items.map((x, i) => <span key={i}><b>◆</b>{x}</span>);
  return <div className="ticker" aria-hidden="true"><div className="ticker-track">{row}{row}</div></div>;
}

"use client";
// 3D blockchain: blocks fly in and lock together as the section scrolls through view (--p), each with
// height, a live-looking SHA-256 hash and the previous block's hash. Hover a block to "mine" a new nonce.
import { useMemo, useState } from "react";

function sha(seed: string) {
  let h = 0x811c9dc5, out = "";
  for (let r = 0; r < 8; r++) {
    for (let i = 0; i < seed.length; i++) { h ^= seed.charCodeAt(i) + r * 131; h = Math.imul(h, 16777619) >>> 0; }
    out += h.toString(16).padStart(8, "0");
  }
  return out;
}

const LABELS = ["GENESIS", "TH · LOGS", "CR · CIPHER", "AI · MODEL", "FLAG · CAW"];

export default function BlockChain({ count = 5 }: { count?: number }) {
  const [nonce, setNonce] = useState<number[]>(() => Array.from({ length: count }, (_, i) => 1000 + i * 37));
  const blocks = useMemo(() => {
    let prev = "0".repeat(64);
    return Array.from({ length: count }, (_, i) => {
      const hash = "0000" + sha(`${i}|${prev}|${nonce[i]}`).slice(4, 64);
      const b = { i, prev, hash, nonce: nonce[i], label: LABELS[i % LABELS.length] };
      prev = hash; return b;
    });
  }, [count, nonce]);
  const mine = (i: number) => setNonce((n) => n.map((x, j) => (j >= i ? x + 1 + ((Math.random() * 97) | 0) : x)));

  return (
    <div className="chain" data-progress>
      {blocks.map((b) => (
        <div key={b.i} className="block-wrap" style={{ ["--k" as any]: b.i }}>
          <div className="block" onMouseEnter={() => mine(b.i)} tabIndex={0} onFocus={() => mine(b.i)} aria-label={`Block ${b.i}: ${b.label}`}>
            <div className="face front">
              <div className="b-head"><span>#{String(b.i).padStart(4, "0")}</span><span>{b.label}</span></div>
              <div className="b-row"><i>HASH</i><code>{b.hash.slice(0, 20)}…</code></div>
              <div className="b-row"><i>PREV</i><code>{b.prev.slice(0, 20)}…</code></div>
              <div className="b-row"><i>NONCE</i><code>{b.nonce}</code></div>
            </div>
            <div className="face top" /><div className="face side" />
          </div>
          {b.i < count - 1 && <div className="link" aria-hidden="true"><span /></div>}
        </div>
      ))}
    </div>
  );
}

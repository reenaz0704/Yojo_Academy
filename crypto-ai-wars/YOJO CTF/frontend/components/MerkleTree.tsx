"use client";
// Merkle tree: transactions hash pairwise into a single root. Levels assemble bottom-up as the section scrolls in;
// hovering a leaf lights its proof path to the root.
import { useState } from "react";
const LEAVES = ["TX·THREAT", "TX·LOGS", "TX·CIPHER", "TX·HASH", "TX·AI", "TX·KEYS", "TX·FLAG", "TX·SCORE"];
export default function MerkleTree() {
  const [hot, setHot] = useState<number | null>(null);
  const W = 640, levels = [8, 4, 2, 1], y = (l: number) => 300 - l * 88;
  const x = (l: number, i: number) => (W / levels[l]) * (i + .5);
  const on = (l: number, i: number) => hot !== null && (hot >> l) === i;
  return (
    <div className="merkle" data-sr>
      <svg viewBox={`0 0 ${W} 340`} role="img" aria-label="Merkle tree hashing transactions into one root">
        {levels.slice(0, 3).map((n, l) => Array.from({ length: n }).map((_, i) => (
          <path key={`e${l}-${i}`} className={`m-edge ${on(l, i) ? "hot" : ""}`} style={{ ["--l" as any]: l }}
            d={`M${x(l, i)} ${y(l) - 16} C${x(l, i)} ${y(l) - 50}, ${x(l + 1, i >> 1)} ${y(l + 1) + 50}, ${x(l + 1, i >> 1)} ${y(l + 1) + 16}`} />)))}
        {levels.map((n, l) => Array.from({ length: n }).map((_, i) => (
          <g key={`n${l}-${i}`} className={`m-node lv${l} ${on(l, i) ? "hot" : ""}`} style={{ ["--l" as any]: l }}
            onMouseEnter={() => l === 0 && setHot(i)} onMouseLeave={() => setHot(null)}>
            <rect x={x(l, i) - (l === 3 ? 62 : 36)} y={y(l) - 16} width={l === 3 ? 124 : 72} height="32" rx="3" />
            <text x={x(l, i)} y={y(l) + 4} textAnchor="middle">{l === 0 ? LEAVES[i] : l === 3 ? "MERKLE ROOT" : `H${l}·${i}`}</text>
          </g>)))}
      </svg>
      <p className="merkle-cap">Hover a transaction to trace its proof to the root.</p>
    </div>
  );
}

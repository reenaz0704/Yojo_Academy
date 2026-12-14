"use client";
// Diffie–Hellman in motion: your key and the arena's key meet in the middle and derive one shared secret.
export default function KeyExchange({ caption = "Establishing a secure channel" }: { caption?: string }) {
  return (
    <div className="kx" aria-hidden="true">
      <svg viewBox="0 0 320 120">
        <path d="M40 60 C110 10, 210 10, 280 60" className="kx-arc" />
        <path d="M40 60 C110 110, 210 110, 280 60" className="kx-arc" />
        <circle r="5" className="kx-pkt"><animateMotion dur="2.6s" repeatCount="indefinite" path="M40 60 C110 10, 210 10, 280 60" /></circle>
        <circle r="5" className="kx-pkt b"><animateMotion dur="2.6s" repeatCount="indefinite" path="M280 60 C210 110, 110 110, 40 60" /></circle>
        <g className="kx-node"><circle cx="40" cy="60" r="18" /><text x="40" y="64" textAnchor="middle">YOU</text></g>
        <g className="kx-node"><circle cx="280" cy="60" r="18" /><text x="280" y="64" textAnchor="middle">CAW</text></g>
        <g className="kx-key"><circle cx="160" cy="60" r="12" /><text x="160" y="64" textAnchor="middle">🔑</text></g>
      </svg>
      <div className="kx-cap"><span>g<sup>a</sup> mod p</span><b>{caption}</b><span>g<sup>b</sup> mod p</span></div>
    </div>
  );
}

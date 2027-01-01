// The participation certificate from Yojo Solutions (owner, 29 Dec): A4 landscape, in the light theme's orange and violet with gold.
// The college gives the winner and runner-up certificates, so there are none here.
// One drawing for the screen, the printer and the PDF file, so all three look the same.
import { Cinzel, Cormorant_Garamond, Mrs_Saint_Delafield } from "next/font/google";

const cinzel = Cinzel({ subsets: ["latin"], weight: ["500", "700", "900"], display: "swap", preload: false });
const serif = Cormorant_Garamond({ subsets: ["latin"], weight: ["500", "600", "700"], display: "swap", preload: false });
const sign = Mrs_Saint_Delafield({ subsets: ["latin"], weight: "400", display: "swap", preload: false });

export type Cert = {
  certificate: string; team: string;
  full_name: string; registration_number: string; department: string; year_of_study: string; college: string;
};
const W = 1123, H = 794;
const DATE = "30 December 2026";

// SVG text does not wrap or shrink by itself. `wide` is the average letter width of the font, a little on the safe side.
const fit = (text: string, size: number, width: number, wide: number) => Math.min(size, width / (text.length * wide));
const ring = (n: number, r1: number, r2: number) => Array.from({ length: n * 2 }, (_, i) => {
  const a = (i * Math.PI) / n, r = i % 2 ? r2 : r1;
  return `${(r * Math.sin(a)).toFixed(2)},${(-r * Math.cos(a)).toFixed(2)}`;
}).join(" ");

export default function Certificate({ c }: { c: Cert }) {
  const id = c.certificate; // gradients need their own names when many certificates are on one page
  const [light, mid, dark] = ["#FFF1B8", "#E9B93A", "#9A6B00"];
  const cin = { fontFamily: cinzel.style.fontFamily }, ser = { fontFamily: serif.style.fontFamily, fontVariantNumeric: "lining-nums" as const };
  const about = [c.registration_number && `Reg. No. ${c.registration_number}`, c.department, c.year_of_study].filter(Boolean).join("   |   ");
  const team = c.team ? `as a member of team ${c.team}` : "";
  return (
    <svg className="certificate" viewBox={`0 0 ${W} ${H}`} xmlns="http://www.w3.org/2000/svg" role="img" aria-label={`Certificate for ${c.full_name}: participation`} textAnchor="middle">
      <defs>
        <linearGradient id={`${id}-paper`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#FFFFFF" /><stop offset=".55" stopColor="#FFFCF8" /><stop offset="1" stopColor="#FFF1E3" /></linearGradient>
        <linearGradient id={`${id}-gold`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#8F6400" /><stop offset=".25" stopColor="#F3D06A" /><stop offset=".5" stopColor="#B07D00" /><stop offset=".75" stopColor="#F7DC8A" /><stop offset="1" stopColor="#8F6400" /></linearGradient>
        <linearGradient id={`${id}-title`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#C99412" /><stop offset=".5" stopColor="#8F6400" /><stop offset="1" stopColor="#B8860B" /></linearGradient>
        <linearGradient id={`${id}-brand`} x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#D9400A" /><stop offset=".5" stopColor="#B0246B" /><stop offset="1" stopColor="#6D28D9" /></linearGradient>
        <radialGradient id={`${id}-metal`} cx=".35" cy=".3" r=".9"><stop offset="0" stopColor={light} /><stop offset=".55" stopColor={mid} /><stop offset="1" stopColor={dark} /></radialGradient>
        <clipPath id={`${id}-in`}><rect x="26" y="26" width={W - 52} height={H - 52} /></clipPath>
      </defs>
      <rect width={W} height={H} fill={`url(#${id}-paper)`} />
      {/* faint rosette behind the text, like on bank paper */}
      <g transform={`translate(${W / 2} 400)`} fill="none" stroke="#B07D00" strokeOpacity=".10" strokeWidth=".8">
        {Array.from({ length: 24 }, (_, i) => <ellipse key={i} rx="300" ry="112" transform={`rotate(${i * 7.5})`} />)}
      </g>
      {/* corner bands in the site's colours: top left, and a smaller one bottom right that stays clear of the signature */}
      {[0, 180].map((r) => (
        <g key={r} clipPath={`url(#${id}-in)`}><g transform={r ? `rotate(180 ${W / 2} ${H / 2}) translate(10.4 10.4) scale(.6)` : undefined}>
          <path d="M26 26H252C196 58 150 92 120 128C84 170 52 214 26 268Z" fill={`url(#${id}-brand)`} />
          <path d="M252 26H276C214 62 166 98 134 138C96 184 58 232 26 292V268C52 214 84 170 120 128C150 92 196 58 252 26Z" fill={`url(#${id}-gold)`} />
          <path d="M296 26C230 66 182 104 148 146C108 194 66 246 26 316" fill="none" stroke="#6D28D9" strokeOpacity=".45" strokeWidth="1.4" />
        </g></g>
      ))}
      <rect x="15" y="15" width={W - 30} height={H - 30} fill="none" stroke={`url(#${id}-gold)`} strokeWidth="7" />
      <rect x="26" y="26" width={W - 52} height={H - 52} fill="none" stroke="#6D28D9" strokeOpacity=".55" strokeWidth="1" />
      <rect x="32" y="32" width={W - 64} height={H - 64} fill="none" stroke={`url(#${id}-gold)`} strokeWidth="1.6" />

      <image href="/brand/yojo-solutions-light.webp" x={W / 2 - 228} y="66" width="210" height="58" />
      <line x1={W / 2} x2={W / 2} y1="70" y2="120" stroke="#B07D00" strokeOpacity=".6" />
      <image href="/brand/wordmark-light.webp" x={W / 2 + 18} y="73" width="210" height="44" />

      <text x={W / 2} y="222" fontSize="64" fontWeight="900" letterSpacing="9" fill={`url(#${id}-title)`} style={cin}>CERTIFICATE</text>
      <text x={W / 2} y="256" fontSize="21" fontWeight="700" letterSpacing="7" fill="#6D28D9" style={cin}>OF PARTICIPATION</text>
      {[-1, 1].map((s) => <g key={s} stroke={`url(#${id}-gold)`} fill="#B07D00"><path d={`M${W / 2 + s * 190} 248.5h${s * 110}v1.4h${-s * 110}z`} stroke="none" /><path d={`M${W / 2 + s * 184} 249l4-4 4 4-4 4z`} transform={s < 0 ? "translate(-8 0)" : undefined} stroke="none" /></g>)}

      <text x={W / 2} y="302" fontSize="20" fontWeight="600" fill="#4A3B63" style={ser}>This certificate is proudly presented to</text>
      <text x={W / 2} y="358" fontSize={fit(c.full_name, 46, 760, 0.76)} fontWeight="700" fill="#1E0B3A" style={cin}>{c.full_name}</text>
      <rect x={W / 2 - 260} y="374" width="520" height="2" fill={`url(#${id}-gold)`} />
      <path d={`M${W / 2 - 7} 375l7-7 7 7-7 7z`} fill="#D9400A" />
      <text x={W / 2} y="406" fontSize={fit(c.college, 23, 780, 0.5)} fontWeight="700" fill="#1E0B3A" style={ser}>{c.college}</text>
      <text x={W / 2} y="432" fontSize={fit(about, 18, 780, 0.5)} fontWeight="600" fill="#4A3B63" style={ser} xmlSpace="preserve">{about}</text>

      <text x={W / 2} y={team ? 482 : 490} fontSize="24" fontWeight="700" fill="#C8370A" style={ser}>for taking part with skill and determination</text>
      {team && <text x={W / 2} y="514" fontSize={fit(team, 21, 780, 0.5)} fontWeight="700" fill="#4C1D95" style={ser}>{team}</text>}
      <text x={W / 2} y={team ? 552 : 532} fontSize="19" fontWeight="600" fill="#4A3B63" style={ser}>in Crypto AI Wars, the Capture The Flag competition conducted by Yojo Solutions</text>
      <text x={W / 2} y={team ? 575 : 555} fontSize="19" fontWeight="600" fill="#4A3B63" style={ser}>{`with Vignan on ${DATE}.`}</text>

      {/* seal */}
      <g transform={`translate(${W / 2} 662)`}>
        <path d="M-26 34L-40 92L-22 82L-10 96L2 40Z" fill="#6D28D9" /><path d="M26 34L40 92L22 82L10 96L-2 40Z" fill="#D9400A" />
        <polygon points={ring(28, 56, 50)} fill={`url(#${id}-metal)`} />
        <circle r="44" fill="none" stroke={dark} strokeOpacity=".7" strokeWidth="1.2" /><circle r="40" fill="none" stroke="#FFFFFF" strokeOpacity=".75" strokeWidth="1" />
        <polygon points={ring(5, 17, 7)} transform="translate(0 -10)" fill="#1E0B3A" /><text y="22" fontSize="8.8" fontWeight="700" letterSpacing=".3" fill="#1E0B3A" style={cin}>PARTICIPANT</text>
      </g>

      {/* the principal's own signature, with their agreement (30 Dec); the Yojo signatory holds both posts */}
      <image href="/brand/principal-signature.webp" x="215" y="606" width="96" height="84" />
      {[["Dr. Sudhakar Jyothula", "Principal", "Vignan's Institute of Information Technology", 268], ["Roja Rani P", "Managing Director and Chairman", "Yojo Solutions", W - 268]].map(([name, role, org, x]) => (
        <g key={name} transform={`translate(${x} 0)`}>
          <line x1="-128" x2="128" y1="682" y2="682" stroke="#1E0B3A" strokeWidth="1.2" />
          <text y="707" fontSize="18" fontWeight="700" fill="#1E0B3A" style={cin}>{name}</text>
          <text y="726" fontSize="16" fontWeight="600" fill="#4A3B63" style={ser}>{role}</text>
          <text y="742" fontSize="15" fontWeight="600" fill="#4A3B63" style={ser}>{org}</text>
        </g>
      ))}
      <g transform={`translate(${W - 268} 657) rotate(-4)`} fill="#1B2A6B"><text fontSize="58" style={{ fontFamily: sign.style.fontFamily }}>Roja Rani P</text></g>
      <text x={W - 48} y="60" textAnchor="end" fontSize="13" fontWeight="600" fill="#4A3B63" style={ser}>{`Certificate No. ${c.certificate}`}</text>
    </svg>
  );
}

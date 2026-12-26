// Point-by-point list used across pages: icon, bold title, one-line detail, revealed on scroll.
import type { ReactNode } from "react";
export type Point = { icon: ReactNode; title: string; text: string };
export default function Points({ items, cols = 2 }: { items: Point[]; cols?: 2 | 3 }) {
  return (
    <div className={`points points-${cols}`}>
      {items.map((p, i) => (
        <div key={p.title} className="point card card-hover" data-sr style={{ transitionDelay: `${(i % cols) * 90}ms` }}>
          <div className="point-ico">{p.icon}</div>
          <div><b>{p.title}</b><span>{p.text}</span></div>
        </div>
      ))}
    </div>
  );
}

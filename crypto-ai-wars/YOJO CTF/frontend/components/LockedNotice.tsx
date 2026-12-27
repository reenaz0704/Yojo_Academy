"use client";
// Explains why a locked mission does not open: the competition has not started, or an earlier mission is unsolved.
import { useEffect, useRef } from "react";
import Link from "next/link";
import { Lock, LockOpen } from "lucide-react";

type Mission = { code: string; name: string; step: number; locked: boolean; solved: boolean };

export default function LockedNotice({ code, list, started, onClose }: { code: string; list: Mission[]; started: boolean; onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => { box.current?.showModal(); }, []);

  const m = list.find((c) => c.code === code);
  if (!m) return null;
  const current = list.find((c) => !c.locked && !c.solved);
  const go = m.locked ? (started ? current : undefined) : m;
  const title = !m.locked ? "This mission is now open" : started ? "This mission is locked" : "The competition has not started yet";

  return (
    <dialog ref={box} className="card pad-lg locked-notice" aria-labelledby="locked-title" onClose={onClose}
      onClick={(e) => { if (e.target === e.currentTarget) box.current?.close(); }}>
      {m.locked ? <Lock size={30} color="var(--accent)" /> : <LockOpen size={30} color="var(--accent)" />}
      <h2 id="locked-title">{title}</h2>
      {!m.locked ? <p><b>{m.name}</b> is ready for you.</p>
        : started ? <p>Missions open one at a time. {current ? <>Solve <b>mission {current.step}: {current.name}</b> first, then keep going in order to reach <b>{m.name}</b>.</> : <>Solve the earlier missions first to open <b>{m.name}</b>.</>}</p>
        : <p><b>{m.name}</b> will stay locked until the organisers start the event. Mission 1 opens first, and each mission you solve opens the next one.</p>}
      <div className="row-wrap">
        {go && <Link href={`/challenges/${go.code}`} className="btn btn-primary">{m.locked ? `Go to mission ${go.step}` : "Open mission"}</Link>}
        <button type="button" className={go ? "btn" : "btn btn-primary"} onClick={() => box.current?.close()}>{go ? "Close" : "Got it"}</button>
      </div>
    </dialog>
  );
}

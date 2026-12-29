"use client";
// The player's own place, in words. On the scoreboard the rank comes from the board itself, so it moves with it.
export type Me = { competitor_key: string; display_name: string; rank: number | null; total_competitors: number; score: number; solved: number; total_challenges: number; phase: string };

export default function YourRank({ me, rank = me.rank, of = me.total_competitors, score = me.score, solved = me.solved }: { me: Me; rank?: number | null; of?: number; score?: number; solved?: number }) {
  const over = me.phase === "ended" || me.phase === "results_published";
  return (
    <div className="card your-rank">
      <div className="v">{rank ? `#${rank}` : "—"}</div>
      <div>
        <strong>{rank ? `${over ? "Your final rank" : "Your rank"}: ${rank} of ${of}` : over ? "You have no rank" : "No rank yet"}</strong>
        <div className="hint">{rank ? `${me.display_name} · ${score} points · ${solved} of ${me.total_challenges} solved` : over ? "Only players with points are ranked." : "You get a rank with your first points."}</div>
      </div>
    </div>
  );
}

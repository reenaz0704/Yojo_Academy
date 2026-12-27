"use client";
import { Flag, ShieldOff, Share2, Gauge, Lightbulb, Trophy, Bot, Gavel, Download, Wrench, Users } from "lucide-react";
import Decrypt from "@/components/Decrypt";
import Nav from "@/components/Nav";
import Footer from "@/components/Footer";
import Points from "@/components/Points";
import KeyExchange from "@/components/KeyExchange";

export default function Rules() {
  return (
    <>
      <Nav />
      <main className="container" style={{ paddingTop: 28, paddingBottom: 60 }}>
        <section className="feature" style={{ marginTop: 10 }}>
          <header className="page-head" data-sr>
            <div className="kicker">// RULES OF ENGAGEMENT</div>
            <h1 className="page-title"><Decrypt text="Rules" /></h1>
            <p className="hint lead">Eight rules keep the war fair. Read them once, then go hunting.</p>
          </header>
          <div className="card pad-lg" data-sr><KeyExchange caption="Fair play handshake" /></div>
        </section>
        <Points items={[
          { icon: <Flag size={20} />, title: "Flag format", text: "Flags look like CAW{...}. Submit exactly what you recover." },
          { icon: <ShieldOff size={20} />, title: "Hands off the platform", text: "Data is synthetic. Never attack the platform, its network or players." },
          { icon: <Share2 size={20} />, title: "No flag sharing", text: "Sharing flags or solutions can get you disqualified." },
          { icon: <Gauge size={20} />, title: "Rate limits", text: "Spamming submissions is throttled; repeated abuse suspends the account." },
          { icon: <Lightbulb size={20} />, title: "Hints cost points", text: "Deducted once, and a challenge score never goes negative." },
          { icon: <Trophy size={20} />, title: "Ranking", text: "Most points wins; ties go to whoever reached the total first." },
          { icon: <Bot size={20} />, title: "AI assistance", text: "Only when organisers switch it on. Off in the final round." },
          { icon: <Gavel size={20} />, title: "Final word", text: "Organisers' decisions on scoring and conduct are final." },
        ]} />
        <div className="kicker sec-kick" data-sr style={{ marginTop: 56 }}>// FAQ</div>
        <h2 data-sr>Quick answers</h2>
        <Points cols={3} items={[
          { icon: <Download size={20} />, title: "Evidence downloads", text: "Open a challenge, hit Download and check the SHA-256 first." },
          { icon: <Wrench size={20} />, title: "Your own tools", text: "CyberChef, Wireshark, hashcat, John and scripts are all fair game." },
          { icon: <Users size={20} />, title: "Solo or team", text: "Play alone or in a team of any size. One leader registers the team, which shares that login." },
        ]} />
      </main>
      <Footer />
    </>
  );
}

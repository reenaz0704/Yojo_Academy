"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Moon, Sun, ShieldHalf } from "lucide-react";
import { api, ApiError } from "@/lib/api";

type Me = { full_name: string; role: string } | null;

const LINKS = [
  ["/", "Home"],
  ["/about", "About"],
  ["/challenges", "Challenges"],
  ["/scoreboard", "Scoreboard"],
  ["/rules", "Rules"],
];

export default function Nav() {
  const path = usePathname();
  const router = useRouter();
  const [me, setMe] = useState<Me>(null);
  const [theme, setTheme] = useState("dark");
  // Use the brand lockup image when present; fall back to the text mark otherwise.
  const [brandOk, setBrandOk] = useState(true);

  useEffect(() => {
    setTheme(document.documentElement.getAttribute("data-theme") || "dark");
    api.get<Me>("/auth/me").then(setMe).catch(() => setMe(null));
  }, [path]);

  function toggleTheme() {
    const t = theme === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", t);
    localStorage.setItem("caw-theme", t);
    setTheme(t);
  }

  async function logout() {
    try { await api.post("/auth/logout"); } catch (e) { if (!(e instanceof ApiError)) throw e; }
    setMe(null);
    router.push("/");
  }

  return (
    <nav className="nav">
      <div className="container nav-inner">
        <Link href="/" className="brand" aria-label="Crypto AI Wars — home">
          {brandOk ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img className="brand-logo" src="/brand/wordmark.png" alt="Crypto AI Wars" onError={() => setBrandOk(false)} />
          ) : (
            <span className="brand-text"><ShieldHalf size={20} color="var(--accent)" /> CRYPTO <b>AI</b> WARS</span>
          )}
        </Link>
        <div className="row" style={{ gap: 16 }}>
          {LINKS.map(([href, label]) => (
            <Link key={href} href={href} className={`navlink${path === href ? " active" : ""}`}>{label}</Link>
          ))}
        </div>
        <div className="spacer" />
        <button className="btn btn-ghost" aria-label="Toggle theme" onClick={toggleTheme}>
          {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
        </button>
        {me ? (
          <>
            <Link href="/dashboard" className="btn btn-ghost">Dashboard</Link>
            {me.role === "admin" && <Link href="/admin" className="btn btn-ghost">Admin</Link>}
            <button className="btn" onClick={logout}>Log out</button>
          </>
        ) : (
          <>
            <Link href="/login" className="btn btn-ghost">Login</Link>
            <Link href="/register" className="btn btn-primary">Register</Link>
          </>
        )}
      </div>
    </nav>
  );
}

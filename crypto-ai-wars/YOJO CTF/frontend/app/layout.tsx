import type { Metadata } from "next";
import "./globals.css";
import "../components/EntryAnimation.css";
import CipherRain from "@/components/CipherRain";
import FeedbackGate from "@/components/FeedbackGate";
import IdleBanners from "@/components/IdleBanners";
import Interactions from "@/components/Interactions";
import ScrollFX from "@/components/ScrollFX";

export const metadata: Metadata = {
  title: "Crypto AI Wars — Yojo Solutions × Vignan",
  description: "Intelligent Threat Detection & Cryptography Challenge. Hunt the Threat. Break the Cipher. Capture the Flag.",
};

// Set the theme before paint to avoid a flash.
const themeScript = `(function(){try{var t=localStorage.getItem('caw-theme-solar')||'light';document.documentElement.setAttribute('data-theme',t);}catch(e){document.documentElement.setAttribute('data-theme','light');}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          href="https://fonts.googleapis.com/css2?family=Cinzel:wght@600;800&family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;700&family=Space+Mono:wght@400;700&family=Orbitron:wght@600;800&family=Press+Start+2P&display=swap"
          rel="stylesheet"
        />
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <CipherRain />
        <div className="page-aurora" aria-hidden="true"><span className="a1" /><span className="a2" /><span className="a3" /></div>
        <div className="page-vignette" aria-hidden="true" />
        <Interactions />
        <ScrollFX />
        {children}
        <IdleBanners />
        <FeedbackGate />
      </body>
    </html>
  );
}

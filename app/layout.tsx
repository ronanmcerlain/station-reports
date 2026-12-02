import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Silverstone Station Reports",
  description: "Monthly power station reports from Silverstone Energy",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-AU">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link href="https://fonts.googleapis.com/css2?family=Michroma&family=Nunito+Sans:wght@400;600;700&display=swap" rel="stylesheet" />
      </head>
      <body>
        <header className="appbar">
          <div className="wrap">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/ss-logo-white.svg" alt="Silverstone" width={178} height={38} />
            <span className="prod">POWER STATION REPORTING</span>
          </div>
        </header>
        <main className="wrap">{children}</main>
        <footer className="sitefoot">
          <div className="wrap">Silverstone Energy Pty Ltd · 08 6365 5416 · info@sstone.com.au · sstone.com.au</div>
        </footer>
      </body>
    </html>
  );
}

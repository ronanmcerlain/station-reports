import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";
import pkg from "../package.json";
import { currentUser } from "../src/supabase/server";
import { signOut } from "./login/actions";

export const metadata: Metadata = {
  title: "Silverstone Station Reports",
  description: "Monthly power station reports from Silverstone Energy",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const { user, profile } = await currentUser().catch(() => ({ user: null, profile: null }));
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
            {user && (
              <nav className="who">
                {profile?.role === "silverstone" && <Link href="/admin">Admin</Link>}
                <Link href="/portal">Reports</Link>
                <span className="email">{user.email}</span>
                <form action={signOut}><button type="submit" className="link">Sign out</button></form>
              </nav>
            )}
          </div>
        </header>
        <main className="wrap">{children}</main>
        <footer className="sitefoot">
          <div className="wrap" style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}><span>Silverstone Energy Pty Ltd · 08 6365 5416 · info@sstone.com.au · sstone.com.au</span><span>Version {pkg.version.split(".").slice(0, 2).join(".")}</span></div>
        </footer>
      </body>
    </html>
  );
}

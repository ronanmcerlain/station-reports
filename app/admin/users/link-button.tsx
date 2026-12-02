"use client";
import { useState, useTransition } from "react";
import { signInLink } from "./actions";

export function SignInLinkButton({ userId, email }: { userId: string; email: string }) {
  const [link, setLink] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  async function copy(l: string) {
    try { await navigator.clipboard.writeText(l); setMsg("Copied. Send it to " + email + "; it works once and expires in 1 hour."); }
    catch { setMsg("Select the link and copy it."); }
  }
  return (
    <div style={{ display: "grid", gap: 4 }}>
      <button type="button" className="ghost" disabled={pending} onClick={() => start(async () => {
        setMsg(null);
        const r = await signInLink(userId);
        if (r.error || !r.link) { setMsg(r.error ?? "Couldn't create a link."); return; }
        setLink(r.link); await copy(r.link);
      })}>{pending ? "Creating…" : "Get sign-in link"}</button>
      {link && <input readOnly value={link} onFocus={(e) => e.currentTarget.select()} aria-label={`Sign-in link for ${email}`} style={{ width: 260, fontSize: 11 }} />}
      {msg && <span className="muted" style={{ fontSize: 12, maxWidth: 260 }}>{msg}</span>}
    </div>
  );
}

"use client";
import { useActionState, useEffect, useState } from "react";
import { sendLink } from "./actions";

export default function Login() {
  const [state, action, pending] = useActionState(sendLink, {});
  const [linkIssue, setLinkIssue] = useState<string | null>(null);
  useEffect(() => { setLinkIssue(new URLSearchParams(location.search).get("link")); }, []);
  return (
    <section className="card" style={{ maxWidth: 460 }}>
      <span className="eyebrow">Silverstone Energy</span>
      <h1>Sign in</h1>
      {state.sent ? (
        <p style={{ margin: 0 }}>
          If <strong>{state.sent}</strong> has access, a sign-in link is on its way. Open it in this browser. It expires in one hour.
        </p>
      ) : (
        <form action={action} style={{ display: "grid", gap: 12 }}>
          {linkIssue === "device" && <p style={{ margin: 0, color: "var(--amber)" }}>That link has to be opened in the same browser you requested it from. Request a new one here.</p>}
          {linkIssue === "expired" && <p style={{ margin: 0, color: "var(--amber)" }}>That link has expired or was already used. Request a new one.</p>}
          <p className="muted" style={{ margin: 0 }}>Enter your work email and we&apos;ll send you a sign-in link. No password needed.</p>
          <div style={{ display: "grid", gap: 4 }}>
            <label htmlFor="email">Email</label>
            <input id="email" name="email" type="email" autoComplete="email" required />
          </div>
          {state.error && <p style={{ margin: 0, color: "var(--red)" }}>{state.error}</p>}
          <button type="submit" disabled={pending}>{pending ? "Sending…" : "Email me a sign-in link"}</button>
        </form>
      )}
    </section>
  );
}

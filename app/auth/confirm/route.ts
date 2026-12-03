import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { supabaseServer } from "../../../src/supabase/server";

/**
 * Landing point for sign-in and invite links. Handles all three forms Supabase uses:
 *  - ?token_hash=…&type=…  (custom email templates; works on any device)
 *  - ?code=…               (standard sign-in email, PKCE; same browser that asked for the link)
 *  - #access_token=…       (standard invite email; read in the browser, then posted to /auth/session)
 */
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/**
 * Token links show a "Sign in" button first and only sign in when it is pressed (POST).
 * Email security scanners (Gmail, Outlook Safe Links) open links automatically; without this step they
 * would use up the one-time link before the person clicks it.
 */
function confirmPage(tokenHash: string, type: string) {
  return new NextResponse(
    `<!doctype html><html lang="en-AU"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>Sign in · Silverstone</title>
<body style="margin:0;font-family:'Segoe UI',Arial,sans-serif;background:#F5F6F8;color:#3D3D3D">
<div style="background:#003DA5;color:#fff;padding:16px 20px;font-weight:700;letter-spacing:.08em">SILVERSTONE · POWER STATION REPORTING</div>
<form method="post" action="/auth/confirm" style="max-width:420px;margin:40px auto;background:#fff;border:1px solid #DADCDE;border-radius:6px;padding:24px;display:grid;gap:14px">
<p style="margin:0">Click to finish signing in to your monthly power station reports.</p>
<input type="hidden" name="token_hash" value="${esc(tokenHash)}"><input type="hidden" name="type" value="${esc(type)}">
<button type="submit" style="font:inherit;font-weight:700;border:0;border-radius:4px;background:#003DA5;color:#fff;padding:10px 18px;cursor:pointer">Sign in</button>
</form></body></html>`,
    { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } },
  );
}

export async function POST(req: NextRequest) {
  const form = await req.formData();
  const tokenHash = String(form.get("token_hash") ?? "");
  let type = String(form.get("type") ?? "email");
  if (type === "magiclink") type = "email";
  const origin = req.nextUrl.origin;
  if (!tokenHash) return NextResponse.redirect(new URL("/login?link=expired", origin), 303);
  const sb = await supabaseServer();
  const { data, error } = await sb.auth.verifyOtp({ token_hash: tokenHash, type: type as EmailOtpType });
  if (error || !data.user) return NextResponse.redirect(new URL("/login?link=expired", origin), 303);
  return NextResponse.redirect(new URL(await homeFor(sb, data.user.id), origin), 303);
}

export async function GET(req: NextRequest) {
  const url = req.nextUrl;
  const sb = await supabaseServer();
  const tokenHash = url.searchParams.get("token_hash");
  const code = url.searchParams.get("code");

  if (tokenHash) return confirmPage(tokenHash, url.searchParams.get("type") ?? "email");

  if (code) {
    const { data, error } = await sb.auth.exchangeCodeForSession(code);
    if (error || !data.user) return NextResponse.redirect(new URL("/login?link=device", url.origin));
    return NextResponse.redirect(new URL(await homeFor(sb, data.user.id), url.origin));
  }

  if (url.searchParams.get("error_description")) return NextResponse.redirect(new URL("/login?link=expired", url.origin));

  // Tokens in the URL fragment never reach the server: hand them over from the browser.
  return new NextResponse(
    `<!doctype html><meta charset="utf-8"><title>Signing in…</title><body style="font-family:sans-serif;padding:32px">Signing you in…
<script>
const p = new URLSearchParams(location.hash.slice(1));
if (!p.get("access_token")) { location.replace("/login?link=expired"); }
else fetch("/auth/session", { method: "POST", headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ access_token: p.get("access_token"), refresh_token: p.get("refresh_token") }) })
  .then(r => r.json()).then(j => location.replace(j.next || "/login?link=expired"))
  .catch(() => location.replace("/login?link=expired"));
</script>`,
    { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } },
  );
}

async function homeFor(sb: Awaited<ReturnType<typeof supabaseServer>>, userId: string): Promise<string> {
  const { data } = await sb.from("profiles").select("role").eq("user_id", userId).maybeSingle();
  return data?.role === "silverstone" ? "/admin" : "/portal";
}

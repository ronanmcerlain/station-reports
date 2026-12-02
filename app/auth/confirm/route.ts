import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { supabaseServer } from "../../../src/supabase/server";

/**
 * Landing point for sign-in and invite links. Handles all three forms Supabase uses:
 *  - ?token_hash=…&type=…  (custom email templates; works on any device)
 *  - ?code=…               (standard sign-in email, PKCE; same browser that asked for the link)
 *  - #access_token=…       (standard invite email; read in the browser, then posted to /auth/session)
 */
export async function GET(req: NextRequest) {
  const url = req.nextUrl;
  const sb = await supabaseServer();
  const tokenHash = url.searchParams.get("token_hash");
  const code = url.searchParams.get("code");

  if (tokenHash || code) {
    const { data, error } = tokenHash
      ? await sb.auth.verifyOtp({ token_hash: tokenHash, type: (url.searchParams.get("type") ?? "email") as EmailOtpType })
      : await sb.auth.exchangeCodeForSession(code!);
    if (error || !data.user) {
      const reason = code ? "device" : "expired";
      return NextResponse.redirect(new URL(`/login?link=${reason}`, url.origin));
    }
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

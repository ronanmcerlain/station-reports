import { NextResponse } from "next/server";
import { supabaseServer } from "../../../src/supabase/server";

/** Turns tokens from an invite link (URL fragment) into a signed-in cookie session. */
export async function POST(req: Request) {
  const { access_token, refresh_token } = (await req.json().catch(() => ({}))) as { access_token?: string; refresh_token?: string };
  if (!access_token || !refresh_token) return NextResponse.json({ next: "/login?link=expired" });
  const sb = await supabaseServer();
  const { data, error } = await sb.auth.setSession({ access_token, refresh_token });
  if (error || !data.user) return NextResponse.json({ next: "/login?link=expired" });
  const { data: p } = await sb.from("profiles").select("role").eq("user_id", data.user.id).maybeSingle();
  return NextResponse.json({ next: p?.role === "silverstone" ? "/admin" : "/portal" });
}

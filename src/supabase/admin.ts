import "server-only";
import { createClient } from "@supabase/supabase-js";

/** Service-role client. Bypasses row-level security: use only in server code after checking the caller is Silverstone. */
export function supabaseAdmin() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** Emails allowed to become Silverstone admins on first sign-in (SILVERSTONE_ADMIN_EMAILS, comma-separated). */
export function bootstrapAdmins(): string[] {
  return (process.env.SILVERSTONE_ADMIN_EMAILS ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
}

export function siteUrl(): string {
  return (process.env.SITE_URL ?? "https://station-reports-eight.vercel.app").replace(/\/$/, "");
}

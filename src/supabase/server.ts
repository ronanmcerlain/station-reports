import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

/** Supabase client acting as the signed-in user (row-level security applies). */
export async function supabaseServer() {
  const store = await cookies();
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try { list.forEach(({ name, value, options }) => store.set(name, value, options)); } catch { /* called from a server component; middleware refreshes the session */ }
      },
    },
  });
}

export type Profile = { user_id: string; full_name: string | null; role: "silverstone" | "client"; client_id: string | null };

/** The signed-in user and their profile, or nulls. */
export async function currentUser() {
  const sb = await supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return { sb, user: null, profile: null as Profile | null };
  const { data: profile } = await sb.from("profiles").select("user_id, full_name, role, client_id").eq("user_id", user.id).maybeSingle();
  return { sb, user, profile: (profile ?? null) as Profile | null };
}

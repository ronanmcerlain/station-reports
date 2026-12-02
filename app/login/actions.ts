"use server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { supabaseServer } from "../../src/supabase/server";
import { bootstrapAdmins, supabaseAdmin } from "../../src/supabase/admin";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function sendLink(_: unknown, form: FormData): Promise<{ sent?: string; error?: string }> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  if (!EMAIL.test(email)) return { error: "Enter a valid email address." };

  // First sign-in for a Silverstone admin named in SILVERSTONE_ADMIN_EMAILS: create the account.
  if (bootstrapAdmins().includes(email)) {
    const admin = supabaseAdmin();
    const { data: created } = await admin.auth.admin.createUser({ email, email_confirm: true });
    let id = created?.user?.id;
    if (!id) {
      const list = await admin.auth.admin.listUsers({ perPage: 1000 });
      id = list.data.users.find((u) => u.email?.toLowerCase() === email)?.id;
    }
    if (id) await admin.from("profiles").upsert({ user_id: id, role: "silverstone", client_id: null }, { onConflict: "user_id", ignoreDuplicates: true });
  }

  const sb = await supabaseServer();
  const h = await headers();
  const origin = h.get("origin") ?? `https://${h.get("host")}`;
  const { error } = await sb.auth.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo: `${origin}/auth/confirm` } });
  // Don't reveal whether the address has an account.
  if (error && !/signups not allowed|user not found/i.test(error.message)) {
    console.error("[login]", error.message);
    if (/rate limit/i.test(error.message)) return { error: "Too many sign-in emails were requested. Wait a few minutes and try again." };
  }
  return { sent: email };
}

export async function signOut() {
  const sb = await supabaseServer();
  await sb.auth.signOut();
  redirect("/login");
}

"use server";
import { revalidatePath } from "next/cache";
import { currentUser } from "../../../src/supabase/server";
import { siteUrl, supabaseAdmin } from "../../../src/supabase/admin";

async function requireSilverstone() {
  const { profile } = await currentUser();
  if (profile?.role !== "silverstone") throw new Error("Silverstone staff only.");
}

export async function inviteUser(_: unknown, form: FormData): Promise<{ ok?: string; error?: string }> {
  await requireSilverstone();
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const fullName = String(form.get("full_name") ?? "").trim();
  const role = String(form.get("role") ?? "client") as "client" | "silverstone";
  const clientId = String(form.get("client_id") ?? "") || null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "Enter a valid email address." };
  if (role === "client" && !clientId) return { error: "Choose the client company." };

  const admin = supabaseAdmin();
  const { data, error } = await admin.auth.admin.inviteUserByEmail(email, { redirectTo: `${siteUrl()}/auth/confirm`, data: { full_name: fullName } });
  let id = data?.user?.id;
  let note = `Invite sent to ${email}.`;
  if (error) {
    const existing = () => admin.auth.admin.listUsers({ perPage: 1000 }).then((r) => r.data.users.find((u) => u.email?.toLowerCase() === email)?.id);
    if (/already been registered|already registered|exists/i.test(error.message)) {
      id = await existing();
      note = `${email} already had an account; access updated.`;
    } else {
      // Email couldn't be sent (e.g. sending domain not verified yet): add the person anyway.
      const { data: created, error: cErr } = await admin.auth.admin.createUser({ email, email_confirm: true, user_metadata: { full_name: fullName } });
      id = created?.user?.id ?? (await existing());
      if (!id) return { error: `Couldn't add ${email}: ${cErr?.message ?? error.message}` };
      note = `${email} added, but the invite email couldn't be sent. Use “Get sign-in link” and send it to them yourself.`;
    }
  }
  if (!id) return { error: "Couldn't find or create that user." };
  const { error: pErr } = await admin.from("profiles").upsert({ user_id: id, full_name: fullName || null, role, client_id: role === "client" ? clientId : null }, { onConflict: "user_id" });
  if (pErr) return { error: `Saving access failed: ${pErr.message}` };
  revalidatePath("/admin/users");
  return { ok: note };
}

export async function removeAccess(form: FormData) {
  await requireSilverstone();
  const id = String(form.get("user_id"));
  const { user } = await currentUser();
  if (id === user?.id) return; // can't remove yourself
  await supabaseAdmin().auth.admin.deleteUser(id);
  revalidatePath("/admin/users");
}

export async function addClient(_: unknown, form: FormData): Promise<{ ok?: string; error?: string }> {
  await requireSilverstone();
  const name = String(form.get("name") ?? "").trim();
  if (!name) return { error: "Enter the company name." };
  const { error } = await supabaseAdmin().from("clients").insert({ name });
  if (error) return { error: /duplicate/i.test(error.message) ? "That company already exists." : error.message };
  revalidatePath("/admin/users");
  return { ok: `Added ${name}.` };
}

/** One-time sign-in link for a user, created without sending email (for passing on by Teams, SMS etc.). */
export async function signInLink(userId: string): Promise<{ link?: string; error?: string }> {
  await requireSilverstone();
  const admin = supabaseAdmin();
  const { data: u } = await admin.auth.admin.getUserById(userId);
  const email = u?.user?.email;
  if (!email) return { error: "User not found." };
  const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  const hash = data?.properties?.hashed_token;
  if (error || !hash) return { error: `Couldn't create a link: ${error?.message ?? "no token"}` };
  return { link: `${siteUrl()}/auth/confirm?token_hash=${hash}&type=magiclink` };
}

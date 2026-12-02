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
  if (error) {
    if (!/already been registered|already registered|exists/i.test(error.message)) return { error: `Couldn't send the invite: ${error.message}` };
    id = (await admin.auth.admin.listUsers({ perPage: 1000 })).data.users.find((u) => u.email?.toLowerCase() === email)?.id;
  }
  if (!id) return { error: "Couldn't find or create that user." };
  const { error: pErr } = await admin.from("profiles").upsert({ user_id: id, full_name: fullName || null, role, client_id: role === "client" ? clientId : null }, { onConflict: "user_id" });
  if (pErr) return { error: `Invite sent, but saving access failed: ${pErr.message}` };
  revalidatePath("/admin/users");
  return { ok: error ? `${email} already had an account; access updated.` : `Invite sent to ${email}.` };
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

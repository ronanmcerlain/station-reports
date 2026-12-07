import { currentUser } from "../../../src/supabase/server";
import { supabaseAdmin } from "../../../src/supabase/admin";
import { removeAccess } from "./actions";
import { ClientForm, InviteForm } from "./forms";
import { SignInLinkButton } from "./link-button";

export const dynamic = "force-dynamic";

export default async function Users() {
  const { user } = await currentUser();
  const admin = supabaseAdmin();
  const [{ data: clients }, { data: profiles }, users] = await Promise.all([
    admin.from("clients").select("id, name").order("name"),
    admin.from("profiles").select("user_id, full_name, role, client_id, last_seen_at"),
    admin.auth.admin.listUsers({ perPage: 1000 }),
  ]);
  const clientName = new Map((clients ?? []).map((c) => [c.id, c.name]));
  const rows = (profiles ?? []).map((p) => {
    const u = users.data.users.find((x) => x.id === p.user_id);
    const seen = p.last_seen_at ? Date.parse(p.last_seen_at) : 0;
    return { ...p, email: u?.email ?? "–", lastSignIn: u?.last_sign_in_at ?? null, invited: !u?.last_sign_in_at, online: Date.now() - seen < 5 * 60_000, lastSeen: p.last_seen_at as string | null };
  }).sort((a, b) => (a.role + (clientName.get(a.client_id ?? "") ?? "") + a.email).localeCompare(b.role + (clientName.get(b.client_id ?? "") ?? "") + b.email));

  return (
    <>
      <div><span className="eyebrow">Silverstone admin</span><h1>Users</h1></div>
      <section className="card">
        <h2>Invite someone</h2>
        <p className="muted" style={{ margin: 0 }}>They get an email with a sign-in link. Clients see only their own company&apos;s stations and published reports.</p>
        <InviteForm clients={clients ?? []} />
        <ClientForm />
      </section>
      <section className="card">
        <h2>People with access ({rows.length})</h2>
        <p className="muted" style={{ margin: 0, fontSize: 12 }}>Green = active in the last 5 minutes. Refresh the page to update.</p>
        <div className="tw"><table>
          <thead><tr><th>Name</th><th>Email</th><th>Access</th><th>Last active</th><th>Last sign-in</th><th></th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.user_id}>
                <td style={r.online ? { color: "var(--green)", fontWeight: 700 } : undefined}>{r.full_name ?? "–"}{r.online && <span className="chip ok" style={{ marginLeft: 8 }}>Online</span>}</td>
                <td>{r.email}</td>
                <td>{r.role === "silverstone" ? "Silverstone staff" : clientName.get(r.client_id ?? "") ?? "Client"}</td>
                <td>{r.online ? "Now" : r.lastSeen ? new Date(r.lastSeen).toLocaleString("en-AU", { timeZone: "Australia/Perth", dateStyle: "medium", timeStyle: "short" }) : <span className="muted">–</span>}</td>
                <td>{r.lastSignIn ? new Date(r.lastSignIn).toLocaleString("en-AU", { timeZone: "Australia/Perth", dateStyle: "medium", timeStyle: "short" }) : <span className="chip warn">Invited</span>}</td>
                <td><div className="row" style={{ alignItems: "start", flexWrap: "nowrap" }}>
                  <SignInLinkButton userId={r.user_id} email={r.email} />
                  {r.user_id !== user?.id && (
                    <form action={removeAccess}><input type="hidden" name="user_id" value={r.user_id} /><button className="ghost" type="submit">Remove</button></form>
                  )}
                </div></td>
              </tr>
            ))}
          </tbody>
        </table></div>
      </section>
    </>
  );
}

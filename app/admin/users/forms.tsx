"use client";
import { useActionState, useState } from "react";
import { addClient, inviteUser } from "./actions";

export function InviteForm({ clients }: { clients: { id: string; name: string }[] }) {
  const [state, action, pending] = useActionState(inviteUser, {});
  const [role, setRole] = useState("client");
  return (
    <form action={action} style={{ display: "grid", gap: 10 }}>
      <div className="row">
        <div style={{ display: "grid", gap: 4 }}><label htmlFor="full_name">Name</label><input id="full_name" name="full_name" /></div>
        <div style={{ display: "grid", gap: 4 }}><label htmlFor="email">Email</label><input id="email" name="email" type="email" required /></div>
        <div style={{ display: "grid", gap: 4 }}>
          <label htmlFor="role">Access</label>
          <select id="role" name="role" value={role} onChange={(e) => setRole(e.target.value)}>
            <option value="client">Client</option>
            <option value="silverstone">Silverstone staff</option>
          </select>
        </div>
        {role === "client" && (
          <div style={{ display: "grid", gap: 4 }}>
            <label htmlFor="client_id">Company</label>
            <select id="client_id" name="client_id" required defaultValue="">
              <option value="" disabled>Choose…</option>
              {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
        )}
        <button type="submit" disabled={pending} style={{ alignSelf: "end" }}>{pending ? "Sending…" : "Send invite"}</button>
      </div>
      {state.ok && <p style={{ margin: 0, color: "var(--green)" }}>{state.ok}</p>}
      {state.error && <p style={{ margin: 0, color: "var(--red)" }}>{state.error}</p>}
    </form>
  );
}

export function ClientForm() {
  const [state, action, pending] = useActionState(addClient, {});
  return (
    <form action={action} className="row">
      <div style={{ display: "grid", gap: 4 }}><label htmlFor="name">New client company</label><input id="name" name="name" placeholder="e.g. Northern Star Resources" /></div>
      <button type="submit" className="ghost" disabled={pending} style={{ alignSelf: "end" }}>Add company</button>
      {state.ok && <span style={{ color: "var(--green)" }}>{state.ok}</span>}
      {state.error && <span style={{ color: "var(--red)" }}>{state.error}</span>}
    </form>
  );
}

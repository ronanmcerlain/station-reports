"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { generateReport } from "./actions";

export function GenerateButton({ stationId, year, month, label }: { stationId: string; year: number; month: number; label: string }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok?: string; error?: string }>({});
  const router = useRouter();
  return (
    <span className="row" style={{ gap: 8, flexWrap: "nowrap" }}>
      <button type="button" className="ghost" disabled={pending} onClick={() => start(async () => { const r = await generateReport(stationId, year, month); setMsg(r); router.refresh(); })}>
        {pending ? "Working…" : label}
      </button>
      {msg.error && <span style={{ color: "var(--red)", fontSize: 12 }}>{msg.error}</span>}
      {msg.ok && /missing/.test(msg.ok) && <span style={{ color: "var(--amber)", fontSize: 12 }}>{msg.ok}</span>}
    </span>
  );
}

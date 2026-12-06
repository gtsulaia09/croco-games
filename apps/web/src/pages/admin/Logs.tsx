/** Audit log and security events tabs (read-only). */
import { useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { get } from "../../lib/api";
import { useT } from "../../i18n";
import { EmptyState, ErrorText, Spinner } from "../../components/ui";
import { useLoad, type Guard } from "./shared";

/** Pages through the whole audit chain (the server checks it in slices). */
async function verifyWholeChain(guard: Guard): Promise<{ checked: number; brokenAt: number | null }> {
  let checked = 0;
  let from = 0;
  for (let page = 0; page < 1000; page++) {
    const res = await guard(get<{ checked: number; brokenAt: number | null; nextFrom: number | null }>(`/api/admin/audit/verify?from=${from}`));
    checked += res.checked;
    if (res.brokenAt !== null || res.nextFrom === null) return { checked, brokenAt: res.brokenAt };
    from = res.nextFrom;
  }
  return { checked, brokenAt: null };
}

export function Audit({ guard }: { guard: Guard }) {
  const t = useT();
  const { data, error } = useLoad<{ items: Array<{ id: number; ts: number; actor_id: string | null; action: string; target_type: string | null; target_id: string | null; details: unknown; hash: string }> }>(guard, "/api/admin/audit");
  const [chain, setChain] = useState<{ checked: number; brokenAt: number | null } | null>(null);
  const [verifyError, setVerifyError] = useState<unknown>(null);
  return (
    <div className="grid grid-cols-1 gap-3">
      <div className="flex gap-2.5 items-center flex-wrap">
        <button className="btn-secondary btn-sm" onClick={() => verifyWholeChain(guard).then(setChain).catch(setVerifyError)}>
          <CheckCircle2 size={14} /> {t("admin.verifyChain")}
        </button>
        {chain &&
          (chain.brokenAt === null ? (
            <span className="chip bg-primary/15 text-primary border border-primary/35">{t("admin.chainOk", { n: chain.checked })}</span>
          ) : (
            <span className="chip bg-danger/20 text-danger border border-danger/40">{t("admin.chainBroken", { id: chain.brokenAt })}</span>
          ))}
        <ErrorText error={verifyError} />
      </div>
      <ErrorText error={error} />
      <div className="card overflow-x-auto">
        {!data ? (
          <Spinner />
        ) : data.items.length === 0 ? (
          <EmptyState>—</EmptyState>
        ) : (
          <>
          <ul className="md:hidden divide-y divide-line/70 text-xs">
            {data.items.map((a) => (
              <li key={a.id} className="p-3 grid gap-1 min-w-0">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className="font-bold text-white">{a.action}</span>
                  <span className="text-muted tabular-nums">#{a.id}</span>
                  <span className="ml-auto text-muted tabular-nums">{new Date(a.ts).toLocaleString()}</span>
                </div>
                <div className="text-muted break-all">
                  {a.actor_id ?? "system"}
                  {a.target_type ? ` → ${a.target_type}:${a.target_id ?? ""}` : ""}
                </div>
                <div className="font-mono text-[11px] text-text-2 break-all line-clamp-3">{JSON.stringify(a.details)}</div>
                <div className="font-mono text-[11px] text-gold">{a.hash.slice(0, 12)}</div>
              </li>
            ))}
          </ul>
          <table className="hidden md:table w-full text-xs">
            <tbody>
              {data.items.map((a) => (
                <tr key={a.id} className="table-row align-top hover:bg-surface-hover/40">
                  <td className="p-2.5 tabular-nums text-muted">#{a.id}</td>
                  <td className="p-2.5 whitespace-nowrap tabular-nums">{new Date(a.ts).toLocaleString()}</td>
                  <td className="p-2.5 font-bold text-white">{a.action}</td>
                  <td className="p-2.5 text-muted">{a.actor_id ?? "system"}</td>
                  <td className="p-2.5 text-muted">{a.target_type ? `${a.target_type}:${a.target_id ?? ""}` : ""}</td>
                  <td className="p-2.5 font-mono text-[11px] text-muted max-w-60 truncate" title={JSON.stringify(a.details)}>
                    {JSON.stringify(a.details)}
                  </td>
                  <td className="p-2.5 font-mono text-[11px] text-gold">{a.hash.slice(0, 12)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </>
        )}
      </div>
    </div>
  );
}

export function SecurityEvents({ guard }: { guard: Guard }) {
  const t = useT();
  const [kind, setKind] = useState("");
  const { data, error } = useLoad<{ items: Array<{ id: number; ts: number; kind: string; user_id: string | null; country: string | null; details: unknown }> }>(guard, `/api/admin/security-events${kind ? `?kind=${encodeURIComponent(kind)}` : ""}`);
  return (
    <div className="grid grid-cols-1 gap-3">
      <input className="input sm:max-w-xs" placeholder={t("admin.kindPlaceholder")} value={kind} onChange={(e) => setKind(e.target.value.replace(/[^a-z_.]/g, ""))} maxLength={40} aria-label="kind" />
      <ErrorText error={error} />
      <div className="card overflow-x-auto">
        {!data ? (
          <Spinner />
        ) : data.items.length === 0 ? (
          <EmptyState>—</EmptyState>
        ) : (
          <>
          <ul className="md:hidden divide-y divide-line/70 text-xs">
            {data.items.map((e) => (
              <li key={e.id} className="p-3 grid gap-1 min-w-0">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className="font-bold text-white">{e.kind}</span>
                  {e.country && <span className="text-muted">{e.country}</span>}
                  <span className="ml-auto text-muted tabular-nums">{new Date(e.ts).toLocaleString()}</span>
                </div>
                <div className="text-muted break-all">{e.user_id ?? "—"}</div>
                <div className="font-mono text-[11px] text-text-2 break-all line-clamp-3">{JSON.stringify(e.details)}</div>
              </li>
            ))}
          </ul>
          <table className="hidden md:table w-full text-xs">
            <tbody>
              {data.items.map((e) => (
                <tr key={e.id} className="table-row align-top hover:bg-surface-hover/40">
                  <td className="p-2.5 whitespace-nowrap tabular-nums">{new Date(e.ts).toLocaleString()}</td>
                  <td className="p-2.5 font-bold text-white">{e.kind}</td>
                  <td className="p-2.5 text-muted">{e.user_id ?? "—"}</td>
                  <td className="p-2.5 text-muted">{e.country ?? ""}</td>
                  <td className="p-2.5 font-mono text-[11px] text-muted max-w-80 truncate" title={JSON.stringify(e.details)}>
                    {JSON.stringify(e.details)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </>
        )}
      </div>
    </div>
  );
}

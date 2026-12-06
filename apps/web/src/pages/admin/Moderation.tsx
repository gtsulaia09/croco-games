/** Live moderation tabs: active rooms, player reports and integrity flags. */
import { useState } from "react";
import { ShieldAlert } from "lucide-react";
import { type PublicUser } from "@croco/shared/client";
import { post } from "../../lib/api";
import { useSession } from "../../store/session";
import { useT } from "../../i18n";
import { EmptyState, ErrorText, Spinner, UserName } from "../../components/ui";
import { useLoad, useStaff, type Guard } from "./shared";
import { VoidLiveButton } from "./AdminTools";

export function Rooms({ guard }: { guard: Guard }) {
  const t = useT();
  const staff = useStaff();
  const { data, error, reload, setError } = useLoad<{ items: Array<{ id: string; game_type: string; name: string; visibility: string; players: number; max_players: number; phase: string; stage: string | null }> }>(guard, "/api/admin/rooms");
  return (
    <div className="card">
      <ErrorText error={error} />
      {!data ? (
        <Spinner />
      ) : data.items.length === 0 ? (
        <EmptyState>{t("rooms.empty")}</EmptyState>
      ) : (
        <ul className="divide-y divide-line/70 text-sm">
          {data.items.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 p-3 sm:px-4 hover:bg-surface-hover/50 min-w-0">
              <div className="min-w-0 flex-1 basis-60">
                <div className="font-semibold text-white break-words">{r.name}</div>
                <div className="text-xs text-muted mt-0.5 flex flex-wrap gap-x-2">
                  <span className="text-text-2">{t(`games.${r.game_type}.name`)}</span>
                  <span className="tabular-nums">
                    {r.players}/{r.max_players} · {r.phase} {r.stage ?? ""} · {r.visibility}
                  </span>
                </div>
              </div>
              <div className="flex flex-wrap gap-1 ml-auto">
                {r.phase === "playing" && staff.can("matches.force_terminate", r.game_type) && <VoidLiveButton guard={guard} roomId={r.id} onDone={reload} />}
                {staff.can("rooms.close", r.game_type) && (
                  <button className="btn-danger btn-sm" onClick={() => guard(post(`/api/admin/rooms/${r.id}/close`)).then(reload).catch(setError)}>
                    {t("admin.closeRoom")}
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Resolve({ onResolve }: { onResolve(resolution: "dismissed" | "actioned", note: string): void }) {
  const t = useT();
  const [note, setNote] = useState("");
  return (
    <div className="flex flex-wrap gap-1.5 items-center pt-1">
      <input className="input h-8.5 flex-1 min-w-[10rem] sm:flex-none sm:w-64 text-xs" maxLength={500} placeholder={t("admin.note")} value={note} onChange={(e) => setNote(e.target.value)} aria-label={t("admin.note")} />
      <button className="btn-ghost btn-sm" onClick={() => onResolve("dismissed", note)}>
        {t("admin.dismiss")}
      </button>
      <button className="btn-primary btn-sm" onClick={() => onResolve("actioned", note)}>
        {t("admin.action")}
      </button>
    </div>
  );
}

export function Reports({ guard }: { guard: Guard }) {
  const t = useT();
  const staff = useStaff();
  const myId = useSession((s) => s.me?.profile?.id);
  const [status, setStatus] = useState<"open" | "closed">("open");
  const [mine, setMine] = useState(false);
  const { data, error, reload, setError } = useLoad<{
    items: Array<{ id: string; reporter: PublicUser | null; target: PublicUser | null; assignee: PublicUser | null; room_id: string | null; game_type: string | null; message_snapshot: string | null; reason: string; details: string | null; status: string; created_at: number }>;
  }>(guard, `/api/admin/reports?status=${status}${mine ? "&assigned=me" : ""}`);
  return (
    <div className="grid grid-cols-1 gap-3">
      <div className="flex gap-1.5">
        {(["open", "closed"] as const).map((s) => (
          <button key={s} className={status === s ? "btn-primary btn-sm" : "btn-secondary btn-sm"} onClick={() => setStatus(s)}>
            {t(`admin.${s}`)}
          </button>
        ))}
        <label className="flex items-center gap-1.5 text-xs text-text-2 ml-2">
          <input type="checkbox" className="accent-[var(--color-primary)]" checked={mine} onChange={(e) => setMine(e.target.checked)} />
          {t("admin.onlyMine")}
        </label>
      </div>
      <ErrorText error={error} />
      {!data ? (
        <Spinner />
      ) : data.items.length === 0 ? (
        <EmptyState>—</EmptyState>
      ) : (
        data.items.map((r) => (
          <div key={r.id} className="card p-4 grid gap-2 text-sm min-w-0">
            <div className="flex flex-wrap gap-2 items-center">
              <span className="chip bg-danger/20 text-danger border border-danger/35">{r.reason}</span>
              <UserName user={r.target ?? undefined} className="font-bold text-white max-w-full" />
              <span className="text-xs text-muted">
                ← {r.reporter?.username ?? "—"} · {new Date(r.created_at).toLocaleString()}
                {r.game_type ? ` · ${t(`games.${r.game_type}.name`)}` : ""}
              </span>
              <span className="text-xs text-muted ml-auto">{r.assignee ? t("admin.assignedTo", { name: r.assignee.username }) : t("admin.unassigned")}</span>
              {r.status === "open" && staff.can("reports.assign", r.game_type) && myId && (
                <button
                  className="btn-ghost btn-sm"
                  onClick={() => guard(post(`/api/admin/reports/${r.id}/assign`, { userId: r.assignee?.id === myId ? null : myId })).then(reload).catch(setError)}
                >
                  {r.assignee?.id === myId ? t("admin.unassigned") : t("admin.assignReport")}
                </button>
              )}
            </div>
            {r.message_snapshot && <blockquote className="border-l-2 border-danger/50 pl-3 text-text-2 whitespace-pre-wrap break-words bg-surface-3/60 py-1.5 rounded-r-lg">{r.message_snapshot}</blockquote>}
            {r.details && <p className="text-xs text-muted whitespace-pre-wrap break-words">{r.details}</p>}
            {r.status === "open" && staff.can("reports.resolve", r.game_type) && (
              <Resolve onResolve={(resolution, note) => guard(post(`/api/admin/reports/${r.id}/resolve`, { resolution, note })).then(reload).catch(setError)} />
            )}
          </div>
        ))
      )}
    </div>
  );
}

export function Integrity({ guard }: { guard: Guard }) {
  const { data, error, reload, setError } = useLoad<{ items: Array<{ id: string; match_id: string | null; user: PublicUser | null; kind: string; details: Record<string, unknown>; status: string; created_at: number }> }>(guard, "/api/admin/integrity");
  return (
    <div className="grid grid-cols-1 gap-3">
      <ErrorText error={error} />
      {!data ? (
        <Spinner />
      ) : data.items.length === 0 ? (
        <EmptyState icon={<ShieldAlert size={20} />}>—</EmptyState>
      ) : (
        data.items.map((f) => (
          <div key={f.id} className="card p-4 grid grid-cols-1 gap-2 text-sm min-w-0">
            <div className="flex flex-wrap gap-2 items-center">
              <span className="chip bg-warning/20 text-warning border border-warning/35">{f.kind}</span>
              <UserName user={f.user ?? undefined} className="font-bold text-white" />
              <span className="text-xs text-muted">
                {f.status} · {new Date(f.created_at).toLocaleString()}
              </span>
            </div>
            <pre className="text-xs text-text-2 panel-inset p-3 overflow-x-auto whitespace-pre-wrap break-all">{JSON.stringify(f.details, null, 2)}</pre>
            {f.status === "open" && <Resolve onResolve={(resolution, note) => guard(post(`/api/admin/integrity/${f.id}/resolve`, { resolution, note })).then(reload).catch(setError)} />}
          </div>
        ))
      )}
    </div>
  );
}

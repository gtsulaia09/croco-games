import { useState } from "react";
import { Ban, Download, History, Megaphone, Send } from "lucide-react";
import { GAME_TYPES, type AdminAnnouncementDto, type AdminExportDto, type AdminGameStatsDto, type AdminModerationEntryDto, type PublicUser } from "@croco/shared/client";
import { get, post } from "../../lib/api";
import { useT } from "../../i18n";
import { EmptyState, ErrorText, Modal, Section, Spinner, UserName } from "../../components/ui";
import { useLoad, useStaff, type Guard } from "./shared";

// ───────────────────────── shared pieces ─────────────────────────

/** Asks for a written reason before a destructive action (void). */
function ReasonModal({ title, body, confirm, onSubmit, onClose }: { title: string; body: string; confirm: string; onSubmit(reason: string): Promise<unknown>; onClose(): void }) {
  const t = useT();
  const [reason, setReason] = useState("");
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  return (
    <Modal open onClose={onClose} title={title}>
      <form
        className="grid grid-cols-1 gap-3.5"
        onSubmit={(e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          onSubmit(reason.trim())
            .then(onClose)
            .catch(setError)
            .finally(() => setBusy(false));
        }}
      >
        <p className="text-sm text-text-2">{body}</p>
        <label>
          <span className="label">{t("admin.voidReason")}</span>
          <textarea className="input min-h-20 py-2" minLength={5} maxLength={300} required value={reason} onChange={(e) => setReason(e.target.value)} />
        </label>
        <ErrorText error={error} />
        <div className="flex gap-2 justify-end">
          <button type="button" className="btn-ghost" onClick={onClose}>
            {t("common.cancel")}
          </button>
          <button className="btn-danger" disabled={busy || reason.trim().length < 5}>
            {confirm}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/** Downloads an admin CSV export (admins only; may ask for a fresh authenticator code). */
export function ExportButton({ guard, path, onError }: { guard: Guard; path: string; onError(e: unknown): void }) {
  const t = useT();
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <span className="inline-flex items-center gap-2 flex-wrap">
      <button
        type="button"
        className="btn-secondary btn-sm"
        disabled={busy}
        onClick={() => {
          setBusy(true);
          setNote(null);
          guard(() => get<AdminExportDto>(path))
            .then((r) => {
              const url = URL.createObjectURL(new Blob([r.csv], { type: "text/csv;charset=utf-8" }));
              const a = document.createElement("a");
              a.href = url;
              a.download = r.filename;
              document.body.append(a);
              a.click();
              a.remove();
              setTimeout(() => URL.revokeObjectURL(url), 1000);
              setNote(r.truncated ? t("admin.exportTruncated", { n: r.rows }) : t("admin.exported", { n: r.rows }));
            })
            .catch(onError)
            .finally(() => setBusy(false));
        }}
      >
        <Download size={14} /> {t("admin.exportCsv")}
      </button>
      {note && <span className="text-xs text-muted">{note}</span>}
    </span>
  );
}

// ───────────────────────── overview: activity per game ─────────────────────────

function minutes(ms: number | null): string {
  return ms === null ? "—" : String(Math.max(1, Math.round(ms / 60_000)));
}

export function GameStats({ guard }: { guard: Guard }) {
  const t = useT();
  const [days, setDays] = useState<"7" | "14" | "30">("7");
  const { data, error } = useLoad<AdminGameStatsDto>(guard, `/api/admin/stats/games?days=${days}`);
  const games = data?.games.filter((g) => g.finished || g.voided || g.waitingRooms || g.playingRooms) ?? [];
  const max = Math.max(1, ...games.flatMap((g) => g.perDay));
  return (
    <Section title={t("admin.gameStats")}>
      <div className="flex flex-wrap gap-1.5 mb-3">
        {(["7", "14", "30"] as const).map((d) => (
          <button key={d} className={days === d ? "btn-primary btn-sm" : "btn-secondary btn-sm"} onClick={() => setDays(d)}>
            {t("admin.statsDays", { n: d })}
          </button>
        ))}
      </div>
      <ErrorText error={error} />
      {!data ? (
        <Spinner />
      ) : games.length === 0 ? (
        <p className="text-xs text-muted">—</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="text-[11px] uppercase tracking-wider text-muted">
              <tr>
                <th className="p-2 text-left sticky left-0 z-[1] bg-surface">{t("admin.filterGame")}</th>
                <th className="p-2 text-left">{t("admin.perDay")}</th>
                <th className="p-2 text-right">{t("admin.finishedShort")}</th>
                <th className="p-2 text-right">{t("admin.voidedShort")}</th>
                <th className="p-2 text-right">{t("admin.avgDuration")}</th>
                <th className="p-2 text-right">{t("admin.roomsNow")}</th>
              </tr>
            </thead>
            <tbody>
              {games.map((g) => (
                <tr key={g.gameType} className="table-row">
                  <td className="p-2 font-semibold text-white whitespace-nowrap sticky left-0 z-[1] bg-surface">{t(`games.${g.gameType}.name`)}</td>
                  <td className="p-2">
                    <div className="flex items-end gap-px h-7 min-w-28" role="img" aria-label={`${t(`games.${g.gameType}.name`)}: ${g.perDay.join(", ")}`}>
                      {g.perDay.map((n, i) => (
                        <span key={data.days[i]} className="flex-1 rounded-t-sm bg-gold/75" style={{ height: `${Math.max(n ? 8 : 2, (n / max) * 100)}%`, opacity: n ? 1 : 0.25 }} title={`${data.days[i]}: ${n}`} />
                      ))}
                    </div>
                  </td>
                  <td className="p-2 text-right tabular-nums font-bold text-white">{g.finished}</td>
                  <td className={`p-2 text-right tabular-nums ${g.voided ? "text-danger" : "text-muted"}`}>{g.voided}</td>
                  <td className="p-2 text-right tabular-nums text-text-2">{g.avgDurationMs === null ? "—" : t("admin.minutesShort", { n: minutes(g.avgDurationMs) })}</td>
                  <td className="p-2 text-right tabular-nums text-text-2 whitespace-nowrap">{t("admin.waitingPlaying", { w: g.waitingRooms, p: g.playingRooms })}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Section>
  );
}

// ───────────────────────── rooms: void the running match ─────────────────────────

export function VoidLiveButton({ guard, roomId, onDone }: { guard: Guard; roomId: string; onDone(): void }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="btn-ghost btn-sm text-danger" onClick={() => setOpen(true)}>
        <Ban size={13} /> {t("admin.voidMatch")}
      </button>
      {open && (
        <ReasonModal
          title={t("admin.voidLiveTitle")}
          body={t("admin.voidLiveBody")}
          confirm={t("admin.voidMatch")}
          onClose={() => setOpen(false)}
          onSubmit={(reason) => guard(post(`/api/admin/rooms/${roomId}/void-match`, { reason })).then(onDone)}
        />
      )}
    </>
  );
}

// ───────────────────────── matches with filters, void and export ─────────────────────────

interface AdminMatch {
  id: string;
  room_id: string;
  game_type: string;
  status: string;
  rated: number;
  players: number;
  humans: number;
  started_at: number;
  finished_at: number | null;
  participants: Array<{ seat: number; isBot: boolean; placement: number; score: number; ratingDelta: number | null; user: PublicUser | null }>;
}

interface MatchFilters {
  game: string;
  status: string;
  user: string;
  from: string;
  to: string;
}
const NO_FILTERS: MatchFilters = { game: "", status: "", user: "", from: "", to: "" };

function filterQuery(f: MatchFilters): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) if (v) p.set(k, v);
  const s = p.toString();
  return s ? `?${s}` : "";
}

export function MatchesTab({ guard, initialUser }: { guard: Guard; initialUser?: string }) {
  const t = useT();
  const staff = useStaff();
  const [draft, setDraft] = useState<MatchFilters>({ ...NO_FILTERS, user: initialUser ?? "" });
  const [filters, setFilters] = useState<MatchFilters>(draft);
  const query = filterQuery(filters);
  const { data, error, reload, setError } = useLoad<{ items: AdminMatch[]; nextCursor: string | null }>(guard, `/api/admin/matches${query}`);
  const [more, setMore] = useState<{ items: AdminMatch[]; cursor: string | null; forQuery: string } | null>(null);
  const [voiding, setVoiding] = useState<AdminMatch | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const extra = more?.forQuery === query ? more : null;
  const items = [...(data?.items ?? []), ...(extra?.items ?? [])];
  const cursor = extra ? extra.cursor : (data?.nextCursor ?? null);
  const userValid = !draft.user || /^u_[A-Za-z0-9]{16,32}$/.test(draft.user);

  return (
    <div className="grid grid-cols-1 gap-3">
      <form
        className="card p-3.5 grid grid-cols-2 md:grid-cols-3 xl:grid-cols-[repeat(5,minmax(0,1fr))_auto] gap-2 items-end"
        onSubmit={(e) => {
          e.preventDefault();
          if (!userValid) return;
          setMore(null);
          setFilters(draft);
        }}
      >
        <label>
          <span className="label">{t("admin.filterGame")}</span>
          <select className="input" value={draft.game} onChange={(e) => setDraft({ ...draft, game: e.target.value })}>
            <option value="">{t("admin.allGames")}</option>
            {GAME_TYPES.map((g) => (
              <option key={g} value={g}>
                {t(`games.${g}.name`)}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="label">{t("admin.status")}</span>
          <select className="input" value={draft.status} onChange={(e) => setDraft({ ...draft, status: e.target.value })}>
            <option value="">{t("admin.anyStatus")}</option>
            <option value="active">{t("admin.statusActive")}</option>
            <option value="finished">{t("admin.statusFinished")}</option>
            <option value="void">{t("admin.statusVoid")}</option>
          </select>
        </label>
        <label className="col-span-2 md:col-span-1">
          <span className="label">{t("admin.playerId")}</span>
          <input className={`input font-mono text-xs ${userValid ? "" : "border-danger"}`} placeholder="u_…" maxLength={34} value={draft.user} onChange={(e) => setDraft({ ...draft, user: e.target.value.trim() })} />
        </label>
        <label>
          <span className="label">{t("admin.dateFrom")}</span>
          <input className="input" type="date" value={draft.from} onChange={(e) => setDraft({ ...draft, from: e.target.value })} />
        </label>
        <label>
          <span className="label">{t("admin.dateTo")}</span>
          <input className="input" type="date" value={draft.to} min={draft.from || undefined} onChange={(e) => setDraft({ ...draft, to: e.target.value })} />
        </label>
        <div className="col-span-2 md:col-span-1 flex gap-1.5 [&>button]:flex-1 xl:[&>button]:flex-none">
          <button className="btn-primary btn-sm h-10.5" disabled={!userValid}>
            {t("admin.applyFilters")}
          </button>
          <button
            type="button"
            className="btn-ghost btn-sm h-10.5"
            onClick={() => {
              setDraft(NO_FILTERS);
              setMore(null);
              setFilters(NO_FILTERS);
            }}
          >
            {t("admin.clearFilters")}
          </button>
        </div>
      </form>
      {staff.can("data.export_csv") && (
        <div>
          <ExportButton guard={guard} path={`/api/admin/export/matches${query}`} onError={setError} />
        </div>
      )}
      {done && <p className="chip bg-primary/15 text-primary border border-primary/35 justify-self-start">{done}</p>}
      <ErrorText error={error} />
      {!data ? (
        <Spinner />
      ) : items.length === 0 ? (
        <EmptyState>—</EmptyState>
      ) : (
        items.map((m) => (
          <div key={m.id} className="card p-3.5 grid grid-cols-1 gap-2 text-sm min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-bold text-white text-sm">{t(`games.${m.game_type}.name`)}</span>
              <span className={`chip ${m.status === "finished" ? "bg-primary/15 text-primary" : m.status === "void" ? "bg-danger/15 text-danger" : "bg-warning/15 text-warning"}`}>
                {m.status === "finished" ? t("admin.statusFinished") : m.status === "void" ? t("admin.statusVoid") : t("admin.statusActive")}
              </span>
              {m.rated === 1 && <span className="chip bg-gold/15 text-gold">{t("room.rated")}</span>}
              {m.finished_at && <span className="text-muted tabular-nums">{t("admin.minutesShort", { n: minutes(m.finished_at - m.started_at) })}</span>}
              <span className="text-muted ml-auto tabular-nums">{new Date(m.finished_at ?? m.started_at).toLocaleString()}</span>
              {staff.can("matches.void_finished", m.game_type) && m.status === "finished" && (
                <button className="btn-ghost btn-sm text-danger" onClick={() => setVoiding(m)}>
                  <Ban size={13} /> {t("admin.voidMatch")}
                </button>
              )}
            </div>
            <ul className="flex flex-wrap gap-1.5">
              {m.participants.map((p) => (
                <li key={p.seat} className="rounded-lg bg-surface-2 px-2.5 py-1 text-xs">
                  <span className={p.placement === 1 ? "text-gold font-bold" : "text-muted"}>#{p.placement}</span>{" "}
                  <span className="text-white">{p.isBot ? t("common.bot") : (p.user?.username ?? "—")}</span> <span className="tabular-nums text-text-2">{p.score}</span>
                  {p.ratingDelta !== null && <span className={`tabular-nums ${p.ratingDelta >= 0 ? "text-primary" : "text-danger"}`}> {p.ratingDelta > 0 ? `+${p.ratingDelta}` : p.ratingDelta}</span>}
                </li>
              ))}
            </ul>
          </div>
        ))
      )}
      {cursor && (
        <button
          className="btn-secondary mx-auto"
          onClick={() =>
            guard(get<{ items: AdminMatch[]; nextCursor: string | null }>(`/api/admin/matches${query}${query ? "&" : "?"}cursor=${encodeURIComponent(cursor)}`))
              .then((r) => setMore({ items: [...(extra?.items ?? []), ...r.items], cursor: r.nextCursor, forQuery: query }))
              .catch(setError)
          }
        >
          {t("common.more")}
        </button>
      )}
      {voiding && (
        <ReasonModal
          title={t("admin.voidFinishedTitle")}
          body={t("admin.voidFinishedBody")}
          confirm={t("admin.voidMatch")}
          onClose={() => setVoiding(null)}
          onSubmit={(reason) =>
            guard(() => post<{ alreadyVoid: boolean }>(`/api/admin/matches/${voiding.id}/void`, { reason })).then((r) => {
              setDone(r.alreadyVoid ? t("admin.alreadyVoid") : t("admin.voided"));
              setMore(null);
              reload();
            })
          }
        />
      )}
    </div>
  );
}

// ───────────────────────── announcements ─────────────────────────

export function AnnouncementsTab({ guard }: { guard: Guard }) {
  const t = useT();
  const isAdmin = useStaff().can("messages.broadcast");
  const { data, error, reload, setError } = useLoad<{ items: AdminAnnouncementDto[] }>(guard, "/api/admin/announcements");
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [sent, setSent] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className="grid grid-cols-1 gap-4">
      {isAdmin ? (
        <form
          className="card p-4 sm:p-5 grid gap-3 max-w-2xl border-warning/35"
          onSubmit={(e) => {
            e.preventDefault();
            if (!window.confirm(t("admin.announceConfirm"))) return;
            setBusy(true);
            setSent(null);
            guard(() => post<{ stored: number; live: number }>("/api/admin/announcements", { audience: "all", title: title.trim(), text: text.trim() }))
              .then((r) => {
                setSent(t("admin.announceSent", { stored: r.stored, live: r.live }));
                setTitle("");
                setText("");
                reload();
              })
              .catch(setError)
              .finally(() => setBusy(false));
          }}
        >
          <h2 className="font-bold text-white flex items-center gap-2">
            <Megaphone size={16} className="text-warning" /> {t("admin.announceTitle")}
          </h2>
          <p className="text-xs text-muted">{t("admin.announceHint")}</p>
          <label>
            <span className="label">{t("admin.announceTitleField")}</span>
            <input className="input" minLength={3} maxLength={80} required value={title} onChange={(e) => setTitle(e.target.value)} />
          </label>
          <label>
            <span className="label">{t("admin.announceText")}</span>
            <textarea className="input min-h-24 py-2" minLength={3} maxLength={500} required value={text} onChange={(e) => setText(e.target.value)} />
          </label>
          <div className="flex items-center gap-3 flex-wrap">
            <button className="btn-primary" disabled={busy}>
              <Send size={14} /> {t("admin.announceSend")}
            </button>
            {sent && <span className="chip bg-primary/15 text-primary">{sent}</span>}
          </div>
        </form>
      ) : (
        <p className="text-sm text-muted">{t("admin.announceModNote")}</p>
      )}
      <ErrorText error={error} />
      <Section title={t("admin.announceHistory")} icon={<History size={15} />}>
        {!data ? (
          <Spinner />
        ) : data.items.length === 0 ? (
          <p className="text-xs text-muted">—</p>
        ) : (
          <ul className="grid grid-cols-1 gap-2">
            {data.items.map((a) => (
              <li key={a.id} className="rounded-xl bg-surface-2 border border-line px-3.5 py-2.5 text-sm min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                  <span className={`chip ${a.audience === "all" ? "bg-warning/15 text-warning" : "bg-accent/15 text-accent"}`}>{a.audience === "all" ? t("admin.audienceAll") : (a.target?.username ?? "—")}</span>
                  <span>{t("admin.by", { name: a.actor?.username ?? "—" })}</span>
                  <span className="ml-auto tabular-nums">{new Date(a.ts).toLocaleString()}</span>
                </div>
                <div className="font-bold text-white mt-1 break-words">{a.title}</div>
                <p className="text-text-2 break-words">{a.text}</p>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  );
}

// ───────────────────────── player detail: message + moderation history ─────────────────────────

export function PlayerExtras({ guard, userId }: { guard: Guard; userId: string }) {
  const staff = useStaff();
  if (!staff.can("messages.direct") && !staff.can("users.view_punishment_history")) return null;
  return <PlayerExtrasInner guard={guard} userId={userId} canMessage={staff.can("messages.direct")} canHistory={staff.can("users.view_punishment_history")} />;
}

function PlayerExtrasInner({ guard, userId, canMessage, canHistory }: { guard: Guard; userId: string; canMessage: boolean; canHistory: boolean }) {
  const t = useT();
  const { data, error, reload } = useLoad<{
    history: AdminModerationEntryDto[];
    reportsFiled: Array<{ id: string; reason: string; status: string; created_at: number; target: PublicUser | null }>;
  }>(guard, canHistory ? `/api/admin/users/${userId}/history` : "");
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [sent, setSent] = useState(false);
  const [sendError, setSendError] = useState<unknown>(null);
  return (
    <>
      {canMessage && (
      <form
        className="grid grid-cols-1 gap-2 rounded-2xl border border-line p-3.5"
        onSubmit={(e) => {
          e.preventDefault();
          setSent(false);
          setSendError(null);
          guard(post("/api/admin/announcements", { audience: "user", userId, title: title.trim(), text: text.trim() }))
            .then(() => {
              setSent(true);
              setTitle("");
              setText("");
              reload();
            })
            .catch(setSendError);
        }}
      >
        <h3 className="label">{t("admin.messagePlayer")}</h3>
        <input className="input" minLength={3} maxLength={80} required placeholder={t("admin.announceTitleField")} aria-label={t("admin.announceTitleField")} value={title} onChange={(e) => setTitle(e.target.value)} />
        <textarea className="input min-h-16 py-2" minLength={3} maxLength={500} required placeholder={t("admin.announceText")} aria-label={t("admin.announceText")} value={text} onChange={(e) => setText(e.target.value)} />
        <ErrorText error={sendError} />
        <div className="flex items-center gap-2">
          <button className="btn-secondary btn-sm">
            <Send size={13} /> {t("admin.send")}
          </button>
          {sent && <span className="chip bg-primary/15 text-primary">{t("admin.messageSent")}</span>}
        </div>
      </form>
      )}

      {canHistory && (
      <section>
        <h3 className="label">{t("admin.moderationHistory")}</h3>
        <ErrorText error={error} />
        {!data ? (
          <Spinner />
        ) : data.history.length === 0 ? (
          <p className="text-xs text-muted">—</p>
        ) : (
          <ul className="grid grid-cols-1 gap-1 max-h-56 overflow-y-auto">
            {data.history.map((h) => (
              <li key={h.id} className="rounded-lg bg-surface-2 px-3 py-1.5 text-xs flex flex-wrap gap-x-2 gap-y-0.5">
                <span className="font-bold text-white">{h.action}</span>
                <span className="text-muted">{t("admin.by", { name: h.actor?.username ?? "—" })}</span>
                <span className="text-muted ml-auto tabular-nums">{new Date(h.ts).toLocaleString()}</span>
                {Object.keys(h.details).length > 0 && (
                  <span className="basis-full font-mono text-[11px] text-text-2 break-all">
                    {Object.entries(h.details)
                      .map(([k, v]) => `${k}: ${typeof v === "string" ? v : JSON.stringify(v)}`)
                      .join(" · ")}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
      )}

      {data && data.reportsFiled.length > 0 && (
        <section>
          <h3 className="label">{t("admin.reportsFiledList")}</h3>
          <ul className="grid grid-cols-1 gap-1">
            {data.reportsFiled.map((r) => (
              <li key={r.id} className="rounded-lg bg-surface-2 px-3 py-1.5 text-xs flex flex-wrap items-center gap-2">
                <span className="chip bg-danger/20 text-danger border border-danger/35">{r.reason}</span>
                <UserName user={r.target ?? undefined} className="text-white" />
                <span className="text-muted ml-auto">
                  {r.status} · {new Date(r.created_at).toLocaleDateString()}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

/** Users tab: player search and actions, and the player detail modal. */
import { useState } from "react";
import { AVATAR_IDS, GAME_TYPES } from "@croco/shared/client";
import { post } from "../../lib/api";
import { useSession } from "../../store/session";
import { useT } from "../../i18n";
import { AdminBadge, EmptyState, ErrorText, Modal, Spinner } from "../../components/ui";
import { useLoad, useStaff, type Guard } from "./shared";
import { ExportButton, PlayerExtras } from "./AdminTools";
import { PlayerNotes } from "./StaffPermissions";

interface AdminUserRow {
  id: string;
  username: string | null;
  email: string | null;
  status: string;
  created_at: number;
  last_seen_at: number;
  suspended_until: number | null;
  chat_muted_until: number | null;
  roles: string[];
  guest?: boolean;
}

export function Users({ guard }: { guard: Guard }) {
  const t = useT();
  const staff = useStaff();
  const showEmail = staff.can("users.view_email");
  const myId = useSession((s) => s.me?.profile?.id);
  const [q, setQ] = useState("");
  const [search, setSearch] = useState("");
  const { data, error, reload, setError } = useLoad<{ items: AdminUserRow[] }>(guard, `/api/admin/users${search ? `?q=${encodeURIComponent(search)}` : ""}`);
  const [suspend, setSuspend] = useState<{ id: string; days: number; reason: string; permanent: boolean } | null>(null);
  const [profileId, setProfileId] = useState<string | null>(null);
  // Taken once per visit: render stays pure (the list reloads after every action anyway).
  const [now] = useState(() => Date.now());
  const act = (p: Promise<unknown> | (() => Promise<unknown>)) => guard(p).then(reload).catch(setError);
  const userActions = (u: AdminUserRow) => {
    const target = u.roles.includes("admin");
    return (
      <div className="flex flex-wrap gap-1 md:justify-end">
        <button className="btn-secondary btn-sm" onClick={() => setProfileId(u.id)}>
          {t("admin.profile")}
        </button>
        {!target && u.id !== myId && (
          <>
            {u.status === "suspended" ? (
              staff.can("users.unban") && (
                <button className="btn-secondary btn-sm" onClick={() => act(post(`/api/admin/users/${u.id}/unsuspend`))}>
                  {t("admin.unsuspend")}
                </button>
              )
            ) : (
              (staff.hasAny("users.temporary_ban") || staff.can("users.permanent_ban")) && (
                <button className="btn-danger btn-sm" onClick={() => setSuspend({ id: u.id, days: 1, reason: "", permanent: false })}>
                  {t("admin.suspend")}
                </button>
              )
            )}
            {staff.can("users.revoke_sessions") && (
              <button className="btn-ghost btn-sm" onClick={() => act(post(`/api/admin/users/${u.id}/revoke-sessions`))}>
                {t("admin.revokeSessions")}
              </button>
            )}
            {staff.can("staff.manage_moderators") && !u.guest && (
              <button
                className="btn-ghost btn-sm"
                onClick={() => act(() => post(`/api/admin/users/${u.id}/roles`, { role: "moderator", action: u.roles.includes("moderator") ? "revoke" : "grant" }))}
              >
                {u.roles.includes("moderator") ? t("admin.revokeMod") : t("admin.grantMod")}
              </button>
            )}
          </>
        )}
      </div>
    );
  };
  return (
    <div className="grid grid-cols-1 gap-3">
      <form
        className="flex gap-2 max-w-md"
        onSubmit={(e) => {
          e.preventDefault();
          setSearch(q.trim());
        }}
      >
        <input className="input" value={q} onChange={(e) => setQ(e.target.value)} maxLength={40} aria-label={t("common.search")} placeholder={t("common.search")} />
        <button className="btn-secondary shrink-0">{t("common.search")}</button>
      </form>
      {staff.can("data.export_csv") && (
        <div>
          <ExportButton guard={guard} path="/api/admin/export/users" onError={setError} />
        </div>
      )}
      <ErrorText error={error} />
      <div className="card overflow-x-auto">
        {!data ? (
          <Spinner />
        ) : data.items.length === 0 ? (
          <EmptyState>—</EmptyState>
        ) : (
          <>
          <ul className="md:hidden divide-y divide-line/70">
            {data.items.map((u) => (
              <li key={u.id} className="p-3.5 grid gap-2 text-sm min-w-0">
                <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                  <button className="text-left font-semibold text-white hover:text-primary underline-offset-2 hover:underline min-w-0 break-all py-1.5 -my-1.5" onClick={() => setProfileId(u.id)}>
                    {u.username ?? <span className="text-muted">({u.id})</span>}
                  </button>
                  {u.roles.includes("admin") && <AdminBadge />}
                  {u.roles.includes("moderator") && <span className="chip bg-accent/15 text-accent border border-accent/35">{t("common.moderator")}</span>}
                  {u.guest && <span className="chip bg-surface-3 text-muted border border-line">{t("admin.guestUser")}</span>}
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <span className={`chip ${u.status === "suspended" ? "bg-danger/15 text-danger" : "bg-primary/15 text-primary"}`}>
                    {u.status}
                    {u.suspended_until ? ` → ${new Date(u.suspended_until).toLocaleDateString()}` : ""}
                  </span>
                  {u.chat_muted_until && u.chat_muted_until > now && <span className="chip bg-warning/15 text-warning">{t("admin.muted")}</span>}
                  <span className="text-muted tabular-nums">{new Date(u.last_seen_at).toLocaleString()}</span>
                </div>
                {showEmail && u.email && <div className="text-xs text-muted break-all">{u.email}</div>}
                {userActions(u)}
              </li>
            ))}
          </ul>
          <table className="hidden md:table w-full text-sm">
            <thead className="text-[11px] uppercase tracking-wider text-muted bg-surface-2 border-b border-line">
              <tr>
                <th className="p-3 text-left">{t("leaderboard.player")}</th>
                {showEmail && <th className="p-3 text-left hidden lg:table-cell">{t("admin.email")}</th>}
                <th className="p-3 text-left">{t("admin.status")}</th>
                <th className="p-3 text-left hidden xl:table-cell">{t("common.lastSeen")}</th>
                <th className="p-3" />
              </tr>
            </thead>
            <tbody>
              {data.items.map((u) => {
                const target = u.roles.includes("admin");
                return (
                  <tr key={u.id} className="table-row hover:bg-surface-hover/50">
                    <td className="p-3 font-semibold text-white">
                      <button className="text-left hover:text-primary underline-offset-2 hover:underline py-1.5 -my-1.5" onClick={() => setProfileId(u.id)}>
                        {u.username ?? <span className="text-muted">({u.id})</span>}
                      </button>{" "}
                      {target && <AdminBadge />}
                      {u.roles.includes("moderator") && <span className="chip bg-accent/15 text-accent border border-accent/35 ml-1">{t("common.moderator")}</span>}
                      {u.guest && <span className="chip bg-surface-3 text-muted border border-line ml-1">{t("admin.guestUser")}</span>}
                    </td>
                    {showEmail && <td className="p-3 hidden lg:table-cell text-xs text-muted break-all max-w-56">{u.email ?? "—"}</td>}
                    <td className="p-3 text-xs">
                      <span className={`chip ${u.status === "suspended" ? "bg-danger/15 text-danger" : "bg-primary/15 text-primary"}`}>
                        {u.status}
                        {u.suspended_until ? ` → ${new Date(u.suspended_until).toLocaleDateString()}` : ""}
                      </span>
                      {u.chat_muted_until && u.chat_muted_until > now && <span className="chip bg-warning/15 text-warning ml-1">{t("admin.muted")}</span>}
                    </td>
                    <td className="p-3 text-xs text-muted hidden xl:table-cell tabular-nums whitespace-nowrap">{new Date(u.last_seen_at).toLocaleString()}</td>
                    <td className="p-3">
                      {userActions(u)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          </>
        )}
      </div>
      {profileId && <PlayerModal id={profileId} guard={guard} onClose={() => setProfileId(null)} onChanged={reload} />}
      {suspend && (
        <form
          className="card admin-danger-zone p-4 grid sm:grid-cols-[6rem_1fr_auto_auto] gap-2.5 items-end"
          onSubmit={(e) => {
            e.preventDefault();
            void act(post(`/api/admin/users/${suspend.id}/suspend`, { days: suspend.days, reason: suspend.reason, permanent: suspend.permanent })).then(() => setSuspend(null));
          }}
        >
          <label>
            <span className="label">{t("admin.days")}</span>
            <input
              className="input"
              type="number"
              min={1}
              max={staff.access.limits.maxSuspendDays ?? 3650}
              disabled={suspend.permanent}
              value={suspend.days}
              onChange={(e) => setSuspend({ ...suspend, days: Number(e.target.value) })}
            />
          </label>
          {staff.can("users.permanent_ban") && (
            <label className="flex items-center gap-2 text-xs text-text-2 sm:col-span-4 order-last">
              <input type="checkbox" className="accent-[var(--color-danger)]" checked={suspend.permanent} onChange={(e) => setSuspend({ ...suspend, permanent: e.target.checked })} />
              {t("admin.permanentBan")}
            </label>
          )}
          <label>
            <span className="label">{t("admin.reason")}</span>
            <input className="input" minLength={3} maxLength={300} required value={suspend.reason} onChange={(e) => setSuspend({ ...suspend, reason: e.target.value })} />
          </label>
          <button className="btn-danger">{t("admin.suspend")}</button>
          <button type="button" className="btn-ghost" onClick={() => setSuspend(null)}>
            {t("common.cancel")}
          </button>
        </form>
      )}
    </div>
  );
}

interface PlayerDetail {
  user: {
    id: string;
    username: string | null;
    avatar: string | null;
    email: string | null;
    sign_in_provider: string;
    guest: boolean;
    status: string;
    suspended_until: number | null;
    suspension_reason: string | null;
    chat_muted_until: number | null;
    chat_mute_reason: string | null;
    created_at: number;
    last_seen_at: number;
    roles: string[];
  };
  roomId: string | null;
  isOwner: boolean;
  ratings: Array<{ game_type: string; rating: number; matches: number; wins: number; draws: number; losses: number }>;
  /** null: no users.view_match_history. */
  matches: Array<{ match_id: string; game_type: string; placement: number; score: number; rating_delta: number | null; forfeited: number; finished_at: number; players: number; status: string }> | null;
  /** null: no report / punishment history permission. */
  reports: { against: number; filed: number; recent: Array<{ id: string; reason: string; status: string; message_snapshot: string | null; created_at: number }> } | null;
  /** null: no users.view_connection_details. */
  sessions: Array<{ provider: string; device: string; country: string | null; created_at: number; last_seen_at: number; revoked_at: number | null }> | null;
  friends: number;
}

/** One player's full picture with the moderation actions staff need. */
function PlayerModal({ id, guard, onClose, onChanged }: { id: string; guard: Guard; onClose(): void; onChanged(): void }) {
  const t = useT();
  const staff = useStaff();
  const [avatar, setAvatar] = useState<string>(AVATAR_IDS[0]!);
  const myId = useSession((s) => s.me?.profile?.id);
  const { data, error, reload, setError } = useLoad<PlayerDetail>(guard, `/api/admin/users/${id}`);
  const [muteHours, setMuteHours] = useState(24);
  const [muteReason, setMuteReason] = useState("");
  const [newName, setNewName] = useState("");
  const [ratingGame, setRatingGame] = useState<string>(GAME_TYPES[0]);
  const [ratingValue, setRatingValue] = useState(1500);
  const [done, setDone] = useState<string | null>(null);
  const [now] = useState(() => Date.now());
  const act = (p: Promise<unknown>, message: string) =>
    guard(p)
      .then(() => {
        setDone(message);
        reload();
        onChanged();
      })
      .catch(setError);
  const u = data?.user;
  // Mirrors the server rule (the server decides): never yourself or the Owner; administrators only by the Owner.
  const protectedTarget = Boolean(u && (data.isOwner || u.id === myId || (u.roles.includes("admin") && !staff.access.isOwner) || (u.roles.includes("moderator") && !staff.can("staff.manage_moderators"))));
  const maxMute = staff.access.limits.maxMuteHours;
  const muted = Boolean(u?.chat_muted_until && u.chat_muted_until > now);

  return (
    <Modal open onClose={onClose} title={u?.username ?? t("admin.player")} wide>
      {!data || !u ? (
        error ? <ErrorText error={error} /> : <Spinner />
      ) : (
        <div className="grid grid-cols-1 gap-4 text-sm">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <Info label={t("admin.status")} value={`${u.status}${u.suspended_until ? ` → ${new Date(u.suspended_until).toLocaleString()}` : ""}`} />
            <Info label={t("admin.chat")} value={muted ? `${t("admin.mutedUntil")} ${new Date(u.chat_muted_until!).toLocaleString()}` : t("admin.notMuted")} />
            {staff.can("users.view_email") && <Info label={t("admin.email")} value={u.email ?? "—"} />}
            <Info label={t("admin.provider")} value={u.guest ? t("admin.guestUser") : u.sign_in_provider} />
            <Info label={t("admin.joined")} value={new Date(u.created_at).toLocaleDateString()} />
            <Info label={t("common.lastSeen")} value={new Date(u.last_seen_at).toLocaleString()} />
            {data.reports && <Info label={t("admin.reportsAgainst")} value={`${data.reports.against} · ${t("admin.reportsFiled")} ${data.reports.filed}`} />}
            <Info label={t("admin.friendsCount")} value={String(data.friends)} />
            {data.roomId && <Info label={t("admin.atTable")} value={data.roomId} />}
            {u.suspension_reason && <Info label={t("admin.reason")} value={u.suspension_reason} />}
            {u.chat_mute_reason && muted && <Info label={t("admin.muteReason")} value={u.chat_mute_reason} />}
          </div>

          {done && <p className="chip bg-primary/15 text-primary border border-primary/35 justify-self-start">{done}</p>}
          <ErrorText error={error} />

          {!protectedTarget && (
            <section className="grid grid-cols-1 gap-2.5 rounded-2xl border border-line p-3.5">
              <h3 className="label">{t("admin.moderation")}</h3>
              {!staff.hasAny("users.mute") ? null : muted ? (
                <button className="btn-secondary btn-sm justify-self-start" onClick={() => act(post(`/api/admin/users/${u.id}/unmute`), t("admin.unmuted"))}>
                  {t("admin.unmute")}
                </button>
              ) : (
                <form
                  className="grid sm:grid-cols-[7rem_1fr_auto] gap-2 items-end"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void act(post(`/api/admin/users/${u.id}/mute`, { hours: muteHours, reason: muteReason }), t("admin.mutedDone"));
                  }}
                >
                  <label>
                    <span className="label">{t("admin.hours")}</span>
                    <select className="input" value={muteHours} onChange={(e) => setMuteHours(Number(e.target.value))}>
                      {[1, 6, 24, 72, 168, 720, 8760].filter((h) => maxMute === null || h <= maxMute).map((h) => (
                        <option key={h} value={h}>
                          {h < 24 ? `${h} ${t("admin.hoursShort")}` : `${h / 24} ${t("admin.daysShort")}`}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    <span className="label">{t("admin.reason")}</span>
                    <input className="input" minLength={3} maxLength={300} required value={muteReason} onChange={(e) => setMuteReason(e.target.value)} />
                  </label>
                  <button className="btn-danger">{t("admin.mute")}</button>
                </form>
              )}
              {staff.can("users.change_username") && (
              <form
                className="grid sm:grid-cols-[1fr_auto] gap-2 items-end"
                onSubmit={(e) => {
                  e.preventDefault();
                  void act(post(`/api/admin/users/${u.id}/rename`, { username: newName.trim() }), t("admin.renamed"));
                }}
              >
                <label>
                  <span className="label">{t("admin.rename")}</span>
                  <input className="input" minLength={3} maxLength={20} required placeholder={u.username ?? ""} value={newName} onChange={(e) => setNewName(e.target.value)} />
                </label>
                <button className="btn-secondary">{t("admin.renameSave")}</button>
              </form>
              )}
              {staff.can("users.change_avatar") && (
                <form
                  className="grid sm:grid-cols-[1fr_auto] gap-2 items-end"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void act(post(`/api/admin/users/${u.id}/avatar`, { avatar }), t("admin.saved"));
                  }}
                >
                  <label>
                    <span className="label">{t("admin.avatarReset")}</span>
                    <select className="input" value={avatar} onChange={(e) => setAvatar(e.target.value)}>
                      {AVATAR_IDS.map((a) => (
                        <option key={a} value={a}>
                          {a}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button className="btn-secondary">{t("common.save")}</button>
                </form>
              )}
              <div className="flex flex-wrap gap-2">
                {staff.can("users.revoke_sessions") && (
                  <button className="btn-ghost btn-sm" onClick={() => act(post(`/api/admin/users/${u.id}/revoke-sessions`), t("admin.sessionsRevoked"))}>
                    {t("admin.revokeSessions")}
                  </button>
                )}
                {data.roomId && staff.hasAny("users.force_disconnect") && (
                  <button className="btn-ghost btn-sm" onClick={() => act(post(`/api/admin/users/${u.id}/disconnect`), t("admin.kicked"))}>
                    {t("admin.disconnect")}
                  </button>
                )}
                {data.roomId && staff.hasAny("rooms.kick_players") && (
                  <button className="btn-ghost btn-sm text-danger" onClick={() => act(post(`/api/admin/rooms/${data.roomId}/kick`, { userId: u.id, reason: "Removed by staff" }), t("admin.kicked"))}>
                    {t("admin.kick")}
                  </button>
                )}
              </div>
            </section>
          )}

          {staff.hasAny("users.modify_rating") && u.id !== myId && (
            <form
              className="grid sm:grid-cols-[1fr_7rem_auto] gap-2 items-end rounded-2xl border border-line p-3.5"
              onSubmit={(e) => {
                e.preventDefault();
                void act(post(`/api/admin/users/${u.id}/rating`, { gameType: ratingGame, rating: ratingValue }), t("admin.ratingSaved"));
              }}
            >
              <label>
                <span className="label">{t("admin.setRating")}</span>
                <select className="input" value={ratingGame} onChange={(e) => setRatingGame(e.target.value)}>
                  {GAME_TYPES.filter((g) => staff.can("users.modify_rating", g)).map((g) => (
                    <option key={g} value={g}>
                      {t(`games.${g}.name`)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span className="label">{t("game.rating")}</span>
                <input className="input" type="number" min={0} max={4000} value={ratingValue} onChange={(e) => setRatingValue(Number(e.target.value))} />
              </label>
              <button className="btn-secondary">{t("common.save")}</button>
            </form>
          )}

          <PlayerExtras guard={guard} userId={u.id} />
          {staff.can("users.manage_internal_notes") && <PlayerNotes guard={guard} userId={u.id} />}

          <section>
            <h3 className="label">{t("admin.ratings")}</h3>
            {data.ratings.length === 0 ? (
              <p className="text-xs text-muted">—</p>
            ) : (
              <ul className="grid sm:grid-cols-2 gap-1.5">
                {data.ratings.map((r) => (
                  <li key={r.game_type} className="flex justify-between rounded-lg bg-surface-2 px-3 py-2 text-xs">
                    <span className="text-text-2">{t(`games.${r.game_type}.name`)}</span>
                    <span className="tabular-nums font-bold text-white">
                      {r.rating} · {r.wins}/{r.draws}/{r.losses}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {data.matches && (
          <section>
            <h3 className="label">{t("admin.recentMatches")}</h3>
            {data.matches.length === 0 ? (
              <p className="text-xs text-muted">—</p>
            ) : (
              <ul className="grid grid-cols-1 gap-1 max-h-48 overflow-y-auto">
                {data.matches.map((m) => (
                  <li key={m.match_id} className="flex flex-wrap justify-between gap-x-2 rounded-lg bg-surface-2 px-3 py-1.5 text-xs">
                    <span className="text-text-2">
                      {t(`games.${m.game_type}.name`)} · #{m.placement}/{m.players} · {m.score}
                      {m.forfeited ? ` · ${t("admin.forfeited")}` : ""}
                    </span>
                    <span className="tabular-nums text-muted">
                      {m.rating_delta === null ? "" : m.rating_delta > 0 ? `+${m.rating_delta} · ` : `${m.rating_delta} · `}
                      {new Date(m.finished_at).toLocaleDateString()}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
          )}

          {data.reports && data.reports.recent.length > 0 && (
            <section>
              <h3 className="label">{t("admin.reportsAgainst")}</h3>
              <ul className="grid grid-cols-1 gap-1.5">
                {data.reports.recent.map((r) => (
                  <li key={r.id} className="rounded-lg bg-surface-2 px-3 py-2 text-xs">
                    <span className="chip bg-danger/20 text-danger border border-danger/35 mr-2">{r.reason}</span>
                    <span className="text-muted">
                      {r.status} · {new Date(r.created_at).toLocaleDateString()}
                    </span>
                    {r.message_snapshot && <p className="mt-1 text-text-2 break-words">“{r.message_snapshot}”</p>}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {data.sessions && (
          <section>
            <h3 className="label">{t("settings.sessions")}</h3>
            <ul className="grid grid-cols-1 gap-1">
              {data.sessions.map((s, i) => (
                <li key={i} className="text-xs text-muted">
                  {s.device} · {s.provider} · {s.country ?? "—"} · {new Date(s.last_seen_at).toLocaleString()}
                  {s.revoked_at ? ` · ${t("admin.revoked")}` : ""}
                </li>
              ))}
            </ul>
          </section>
          )}
        </div>
      )}
    </Modal>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-surface-2 border border-line/70 px-3 py-2">
      <div className="text-[11px] uppercase tracking-wider text-muted font-bold">{label}</div>
      <div className="text-white break-words">{value}</div>
    </div>
  );
}

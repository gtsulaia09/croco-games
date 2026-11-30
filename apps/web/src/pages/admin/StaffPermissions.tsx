/**
 * Administration → Staff & Permissions: staff members and their effective permissions, roles
 * (built-in templates and custom roles) with the grouped Permission Manager, role comparison,
 * temporary privileges, two-person approvals, staff activity / permission history and the
 * Owner's staff security settings. Plus the internal notes block of the player profile.
 *
 * Everything shown here is decided again by the server on every request.
 */
import { useState, type FormEvent, type ReactNode } from "react";
import { Check, Clock, GitCompare, History, KeyRound, Plus, ShieldAlert, Trash2, UserPlus, X } from "lucide-react";
import { GAME_TYPES, PERMISSION_GROUPS, PERMISSIONS, type EffectivePermissionDto, type PermissionGroup, type PublicUser, type StaffAccessDto } from "@croco/shared/client";
import { api, ApiError, post } from "../../lib/api";
import { useSession } from "../../store/session";
import { useT } from "../../i18n";
import { EmptyState, ErrorText, Modal, Spinner, UserName } from "../../components/ui";
import { useLoad, useStaff, type Guard } from "./shared";

type Section = "members" | "roles" | "compare" | "temporary" | "approvals" | "activity" | "history" | "security";

interface RoleDto {
  id: string;
  builtin: boolean;
  name: string | null;
  description: string | null;
  /** null for the Owner (holds everything). */
  permissions: string[] | null;
  maxSuspendDays: number | null;
  maxMuteHours: number | null;
  members: number;
}
interface StaffRow {
  user: PublicUser;
  lastSeenAt: number;
  mfaEnrolled: boolean;
  assignments: Array<{ id: string; roleId: string; games: string[] | null; expiresAt: number | null }>;
  grants: number;
}
interface ActivityRow {
  id: number;
  ts: number;
  action: string;
  actor: PublicUser | null;
  target: PublicUser | null;
  targetType: string | null;
  targetId: string | null;
  details: Record<string, unknown>;
}

const PERMS_BY_GROUP = PERMISSION_GROUPS.map((g) => ({ group: g, perms: PERMISSIONS.filter((p) => p.group === g) }));
const EXPIRY_PRESETS = [
  { key: "expiryNone", ms: 0 },
  { key: "expiry1h", ms: 3_600_000 },
  { key: "expiry1d", ms: 86_400_000 },
  { key: "expiry7d", ms: 7 * 86_400_000 },
  { key: "expiry30d", ms: 30 * 86_400_000 },
] as const;

/** Turns a staff API refusal into the matching explanation (self, owner, escalation…). */
function staffError(e: unknown): unknown {
  if (e instanceof ApiError && e.code === "forbidden" && e.fields) {
    const reason = e.fields["permissions"] ?? e.fields["target"] ?? e.fields["expiresAt"];
    if (reason) return { key: `staff.errors.${reason.startsWith("needs_grant") ? "owner_only" : reason}` };
  }
  return e;
}

function useRoleName() {
  const t = useT();
  return (r: { id: string; name: string | null } | undefined, fallbackId?: string) => {
    if (!r) return fallbackId ?? "?";
    if (r.name) return r.name;
    const key = `roles.${r.id}.name`;
    const v = t(key);
    return v === key ? r.id : v;
  };
}

function when(ts: number) {
  return new Date(ts).toLocaleString();
}

function ScopeText({ games }: { games: string[] | null }) {
  const t = useT();
  if (!games) return <span>{t("staff.allGames")}</span>;
  return <span>{t("staff.onlyGames", { games: games.map((g) => t(`games.${g}.name`)).join(", ") })}</span>;
}

function Pill({ children, tone = "muted" }: { children: ReactNode; tone?: "muted" | "gold" | "danger" | "warning" | "primary" | "accent" }) {
  const cls = {
    muted: "bg-surface-3 text-muted border-line",
    gold: "bg-gold/15 text-gold border-gold/40",
    danger: "bg-danger/15 text-danger border-danger/35",
    warning: "bg-warning/15 text-warning border-warning/35",
    primary: "bg-primary/15 text-primary border-primary/35",
    accent: "bg-accent/15 text-accent border-accent/35",
  }[tone];
  return <span className={`chip border ${cls}`}>{children}</span>;
}

export function StaffTab({ guard }: { guard: Guard }) {
  const t = useT();
  const staff = useStaff();
  const isOwner = staff.access.isOwner;
  const canManage = isOwner || staff.can("staff.manage_moderators");
  const canActivity = staff.can("staff.view_activity") || staff.can("staff.view_moderation_history");
  const sections: Section[] = [
    ...(canManage || staff.can("staff.view_activity") ? (["members", "roles", "compare", "temporary", "approvals"] as const) : []),
    ...(canActivity ? (["activity"] as const) : []),
    ...(staff.can("staff.view_activity") ? (["history"] as const) : []),
    ...(isOwner ? (["security"] as const) : []),
  ];
  const [section, setSection] = useState<Section>(sections[0] ?? "activity");
  const roles = useLoad<{ items: RoleDto[] }>(guard, sections.includes("roles") ? "/api/admin/roles" : "");
  if (sections.length === 0) return <ErrorText error={{ key: "admin.noAccessSection" }} />;
  return (
    <div className="grid grid-cols-1 gap-3">
      <div className="flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]" role="tablist" aria-label={t("admin.tabs.staff")}>
        {sections.map((s) => (
          <button key={s} role="tab" aria-selected={section === s} className={section === s ? "btn-primary btn-sm shrink-0" : "btn-secondary btn-sm shrink-0"} onClick={() => setSection(s)}>
            {t(`staff.sections.${s === "roles" ? "roles" : s === "compare" ? "permissions" : s}`)}
          </button>
        ))}
      </div>
      {section === "members" && <Members guard={guard} roles={roles.data?.items ?? []} />}
      {section === "roles" && <Roles guard={guard} roles={roles.data?.items ?? null} reload={roles.reload} error={roles.error} />}
      {section === "compare" && <Compare roles={roles.data?.items ?? []} />}
      {section === "temporary" && <Temporary guard={guard} roles={roles.data?.items ?? []} />}
      {section === "approvals" && <Approvals guard={guard} roles={roles.data?.items ?? []} />}
      {section === "activity" && <ActivityFeed guard={guard} scope="all" />}
      {section === "history" && <ActivityFeed guard={guard} scope="permissions" />}
      {section === "security" && <StaffSecurity guard={guard} />}
    </div>
  );
}

// ───────────────────────────── members ─────────────────────────────

function Members({ guard, roles }: { guard: Guard; roles: RoleDto[] }) {
  const t = useT();
  const roleName = useRoleName();
  const myId = useSession((s) => s.me?.profile?.id);
  const staff = useStaff();
  const { data, error, reload } = useLoad<{ items: StaffRow[] }>(guard, "/api/admin/staff");
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [q, setQ] = useState("");
  const byId = new Map(roles.map((r) => [r.id, r]));
  const items = (data?.items ?? []).filter((m) => !q || m.user.username.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="grid grid-cols-1 gap-3">
      <div className="flex flex-wrap gap-2 items-center">
        <input className="input sm:max-w-xs" placeholder={t("common.search")} aria-label={t("common.search")} value={q} onChange={(e) => setQ(e.target.value)} maxLength={40} />
        {(staff.access.isOwner || staff.can("staff.manage_moderators")) && (
          <button className="btn-secondary btn-sm" onClick={() => setAdding(true)}>
            <UserPlus size={14} /> {t("staff.addStaff")}
          </button>
        )}
      </div>
      <ErrorText error={error} />
      <div className="card overflow-x-auto">
        {!data ? (
          <Spinner />
        ) : items.length === 0 ? (
          <EmptyState>{t("staff.noStaff")}</EmptyState>
        ) : (
          <table className="w-full text-sm">
            <tbody>
              {items.map((m) => (
                <tr key={m.user.id} className="table-row hover:bg-surface-hover/50 align-top">
                  <td className="p-3 min-w-40">
                    <button className="text-left font-semibold text-white hover:text-primary hover:underline underline-offset-2" onClick={() => setOpen(m.user.id)}>
                      <UserName user={m.user} />
                    </button>
                    {m.user.id === myId && <span className="text-xs text-muted ml-1.5">({t("staff.you")})</span>}
                    <div className="text-[11px] text-muted mt-0.5">{t("staff.lastSeen", { time: when(m.lastSeenAt) })}</div>
                  </td>
                  <td className="p-3">
                    <div className="flex flex-wrap gap-1">
                      {m.assignments.map((a) => (
                        <Pill key={a.id} tone={a.roleId === "owner" ? "gold" : a.expiresAt ? "warning" : "accent"}>
                          {roleName(byId.get(a.roleId), a.roleId)}
                          {a.games ? ` · ${a.games.length}` : ""}
                          {a.expiresAt ? <Clock size={10} /> : null}
                        </Pill>
                      ))}
                      {m.grants > 0 && <Pill tone="primary">+{m.grants}</Pill>}
                    </div>
                  </td>
                  <td className="p-3 text-right whitespace-nowrap">{!m.mfaEnrolled && <Pill tone="danger">{t("staff.mfaMissing")}</Pill>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {open && <MemberDetail guard={guard} userId={open} roles={roles} onClose={() => setOpen(null)} onChanged={reload} />}
      {adding && (
        <Modal open onClose={() => setAdding(false)} title={t("staff.addStaff")}>
          <AddStaff guard={guard} roles={roles} onDone={() => { setAdding(false); reload(); }} />
        </Modal>
      )}
    </div>
  );
}

function AddStaff({ guard, roles, onDone }: { guard: Guard; roles: RoleDto[]; onDone(): void }) {
  const t = useT();
  const [userId, setUserId] = useState("");
  return (
    <div className="grid gap-3">
      <label>
        <span className="label">{t("staff.playerId")}</span>
        <input className="input font-mono" value={userId} onChange={(e) => setUserId(e.target.value.trim())} pattern="u_[A-Za-z0-9]{16,32}" maxLength={40} />
      </label>
      <p className="text-xs text-muted">{t("staff.findPlayer")}</p>
      {/^u_[A-Za-z0-9]{16,32}$/.test(userId) && <AssignForm guard={guard} userId={userId} roles={roles} onDone={onDone} />}
    </div>
  );
}

/** Assign a role with an optional game scope and expiry. */
function AssignForm({ guard, userId, roles, onDone }: { guard: Guard; userId: string; roles: RoleDto[]; onDone(): void }) {
  const t = useT();
  const roleName = useRoleName();
  const staff = useStaff();
  const options = roles.filter((r) => r.id !== "owner");
  const [roleId, setRoleId] = useState(options.find((r) => r.id === "moderator")?.id ?? options[0]?.id ?? "");
  const [scoped, setScoped] = useState(false);
  const [games, setGames] = useState<string[]>([]);
  const [expiry, setExpiry] = useState(0);
  const [note, setNote] = useState("");
  const [error, setError] = useState<unknown>(null);
  const [pending, setPending] = useState(false);
  const canExpire = staff.access.isOwner || staff.can("staff.grant_temporary_privileges");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    guard(() =>
      api<{ ok: boolean; pendingApproval?: string }>("POST", `/api/admin/staff/${userId}/assignments`, {
        roleId,
        games: scoped && games.length ? games : null,
        expiresAt: expiry ? Date.now() + expiry : null,
        note,
      }),
    )
      .then((r) => (r.pendingApproval ? setPending(true) : onDone()))
      .catch((x: unknown) => setError(staffError(x)));
  };
  return (
    <form className="grid gap-2.5 rounded-2xl border border-line p-3.5" onSubmit={submit}>
      <h3 className="label">{t("staff.assignRole")}</h3>
      <div className="grid sm:grid-cols-2 gap-2.5">
        <label>
          <span className="label">{t("staff.role")}</span>
          <select className="input" value={roleId} onChange={(e) => setRoleId(e.target.value)}>
            {options.map((r) => (
              <option key={r.id} value={r.id}>
                {roleName(r)}
              </option>
            ))}
          </select>
        </label>
        {canExpire && (
          <label>
            <span className="label">{t("staff.expiry")}</span>
            <select className="input" value={expiry} onChange={(e) => setExpiry(Number(e.target.value))}>
              {EXPIRY_PRESETS.map((p) => (
                <option key={p.key} value={p.ms}>
                  {t(`staff.${p.key}`)}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <GameScope scoped={scoped} setScoped={setScoped} games={games} setGames={setGames} />
      <label>
        <span className="label">{t("staff.note")}</span>
        <input className="input" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
      <ErrorText error={error} />
      {pending && <p className="chip bg-warning/15 text-warning border border-warning/35 justify-self-start">{t("staff.pendingApproval")}</p>}
      <button className="btn-primary btn-sm justify-self-start" disabled={!roleId}>
        <Plus size={14} /> {t("staff.assignRole")}
      </button>
    </form>
  );
}

function GameScope({ scoped, setScoped, games, setGames }: { scoped: boolean; setScoped(v: boolean): void; games: string[]; setGames(v: string[]): void }) {
  const t = useT();
  return (
    <fieldset className="grid gap-1.5">
      <legend className="label">{t("staff.scope")}</legend>
      <div className="flex gap-3 text-xs">
        <label className="flex items-center gap-1.5">
          <input type="radio" checked={!scoped} onChange={() => setScoped(false)} /> {t("staff.scopeAll")}
        </label>
        <label className="flex items-center gap-1.5">
          <input type="radio" checked={scoped} onChange={() => setScoped(true)} /> {t("staff.scopeSome")}
        </label>
      </div>
      {scoped && (
        <div className="flex flex-wrap gap-1.5">
          {GAME_TYPES.map((g) => {
            const on = games.includes(g);
            return (
              <button type="button" key={g} aria-pressed={on} className={on ? "btn-primary btn-sm" : "btn-secondary btn-sm"} onClick={() => setGames(on ? games.filter((x) => x !== g) : [...games, g])}>
                {t(`games.${g}.name`)}
              </button>
            );
          })}
        </div>
      )}
    </fieldset>
  );
}

function MemberDetail({ guard, userId, roles, onClose, onChanged }: { guard: Guard; userId: string; roles: RoleDto[]; onClose(): void; onChanged(): void }) {
  const t = useT();
  const roleName = useRoleName();
  const staff = useStaff();
  const myId = useSession((s) => s.me?.profile?.id);
  const { data, error, reload, setError } = useLoad<{
    user: PublicUser | null;
    access: StaffAccessDto;
    grants: Array<{ id: string; permission: string; effect: "allow" | "deny"; games: string[] | null; expiresAt: number | null; reason: string | null; grantedAt: number }>;
    history: Array<{ id: number; ts: number; action: string; actor: PublicUser | null; details: Record<string, unknown> }>;
  }>(guard, `/api/admin/staff/${userId}`);
  const byId = new Map(roles.map((r) => [r.id, r]));
  const editable = userId !== myId && !data?.access.isOwner;
  const changed = () => {
    reload();
    onChanged();
  };
  const revoke = (path: string) => {
    if (!window.confirm(t("staff.revokeConfirm"))) return;
    guard(() => api("DELETE", path))
      .then(changed)
      .catch((e: unknown) => setError(staffError(e)));
  };
  return (
    <Modal open onClose={onClose} title={data?.user?.username ?? t("staff.sections.members")} wide>
      {!data ? (
        error ? <ErrorText error={error} /> : <Spinner />
      ) : (
        <div className="grid gap-4 text-sm">
          <ErrorText error={error} />
          <section className="grid gap-1.5">
            <h3 className="label">{t("staff.sections.roles")}</h3>
            {data.access.roles.length === 0 && <p className="text-xs text-muted">—</p>}
            <ul className="grid gap-1.5">
              {data.access.roles.map((a) => (
                <li key={a.assignmentId} className="flex flex-wrap items-center gap-2 rounded-xl bg-surface-2 px-3 py-2">
                  <span className="font-bold text-white">{roleName(byId.get(a.roleId), a.roleId)}</span>
                  <span className="text-xs text-muted">
                    <ScopeText games={a.games} /> · {a.expiresAt ? t("staff.expires", { time: when(a.expiresAt) }) : t("staff.permanent")}
                  </span>
                  {editable && a.roleId !== "owner" && (
                    <button className="btn-ghost btn-sm text-danger ml-auto" onClick={() => revoke(`/api/admin/staff/${userId}/assignments/${a.assignmentId}`)}>
                      <X size={13} /> {t("staff.revoke")}
                    </button>
                  )}
                </li>
              ))}
            </ul>
            <p className="text-xs text-muted">
              {t("staff.limits")}:{" "}
              {t("staff.limitsValue", { days: data.access.limits.maxSuspendDays ?? "∞", hours: data.access.limits.maxMuteHours ?? "∞" })}
            </p>
          </section>

          {editable && <AssignForm guard={guard} userId={userId} roles={roles} onDone={changed} />}

          <section className="grid gap-1.5">
            <h3 className="label">{t("staff.grants")}</h3>
            {data.grants.length === 0 ? (
              <p className="text-xs text-muted">{t("staff.noGrants")}</p>
            ) : (
              <ul className="grid gap-1.5">
                {data.grants.map((g) => (
                  <li key={g.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-surface-2 px-3 py-2 text-xs">
                    <Pill tone={g.effect === "allow" ? "primary" : "danger"}>{g.effect === "allow" ? t("staff.allow") : t("staff.deny")}</Pill>
                    <span className="text-white font-semibold">{t(`perm.${g.permission}`)}</span>
                    <span className="text-muted">
                      <ScopeText games={g.games} /> · {g.expiresAt ? t("staff.expires", { time: when(g.expiresAt) }) : t("staff.permanent")}
                    </span>
                    {g.reason && <span className="basis-full text-text-2">{g.reason}</span>}
                    {editable && (
                      <button className="btn-ghost btn-sm text-danger ml-auto" onClick={() => revoke(`/api/admin/staff/${userId}/grants/${g.id}`)}>
                        <Trash2 size={13} />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {editable && staff.access.isOwner && <GrantForm guard={guard} userId={userId} onDone={changed} />}
          </section>

          <section className="grid gap-1.5">
            <h3 className="label">{t("staff.effective")}</h3>
            <p className="text-xs text-muted">{t("staff.effectiveHint")}</p>
            <EffectiveList permissions={data.access.permissions} roles={roles} />
          </section>

          <section className="grid gap-1.5">
            <h3 className="label">{t("staff.sections.history")}</h3>
            <ActivityList items={data.history.map((h) => ({ ...h, target: null, targetType: null, targetId: null }))} />
          </section>
        </div>
      )}
    </Modal>
  );
}

function GrantForm({ guard, userId, onDone }: { guard: Guard; userId: string; onDone(): void }) {
  const t = useT();
  const [permission, setPermission] = useState<string>(PERMISSIONS.find((p) => !("ownerOnly" in p))?.key ?? "");
  const [effect, setEffect] = useState<"allow" | "deny">("allow");
  const [expiry, setExpiry] = useState(0);
  const [reason, setReason] = useState("");
  const [scoped, setScoped] = useState(false);
  const [games, setGames] = useState<string[]>([]);
  const [error, setError] = useState<unknown>(null);
  const [pending, setPending] = useState(false);
  const scopable = PERMISSIONS.find((p) => p.key === permission && "scopable" in p) !== undefined;
  return (
    <form
      className="grid gap-2.5 rounded-2xl border border-line p-3.5"
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        guard(() =>
          api<{ pendingApproval?: string }>("POST", `/api/admin/staff/${userId}/grants`, {
            permission,
            effect,
            games: scopable && scoped && games.length ? games : null,
            expiresAt: expiry ? Date.now() + expiry : null,
            reason,
          }),
        )
          .then((r) => {
            if (r.pendingApproval) setPending(true);
            else {
              setReason("");
              onDone();
            }
          })
          .catch((x: unknown) => setError(staffError(x)));
      }}
    >
      <p className="text-xs text-muted">{t("staff.grantHint")}</p>
      <div className="grid sm:grid-cols-[1fr_auto_auto] gap-2.5 items-end">
        <label>
          <span className="label">{t("staff.sections.permissions")}</span>
          <select className="input" value={permission} onChange={(e) => setPermission(e.target.value)}>
            {PERMS_BY_GROUP.map(({ group, perms }) => (
              <optgroup key={group} label={t(`perm.groups.${group}`)}>
                {perms
                  .filter((p) => !("ownerOnly" in p))
                  .map((p) => (
                    <option key={p.key} value={p.key}>
                      {t(`perm.${p.key}`)}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
        </label>
        <select className="input" value={effect} onChange={(e) => setEffect(e.target.value as "allow" | "deny")} aria-label={t("staff.grantAllow")}>
          <option value="allow">{t("staff.grantAllow")}</option>
          <option value="deny">{t("staff.grantDeny")}</option>
        </select>
        <select className="input" value={expiry} onChange={(e) => setExpiry(Number(e.target.value))} aria-label={t("staff.expiry")}>
          {EXPIRY_PRESETS.map((p) => (
            <option key={p.key} value={p.ms}>
              {t(`staff.${p.key}`)}
            </option>
          ))}
        </select>
      </div>
      {scopable && effect === "allow" && <GameScope scoped={scoped} setScoped={setScoped} games={games} setGames={setGames} />}
      <label>
        <span className="label">{t("staff.grantReason")}</span>
        <input className="input" minLength={3} maxLength={300} required value={reason} onChange={(e) => setReason(e.target.value)} />
      </label>
      <ErrorText error={error} />
      {pending && <p className="chip bg-warning/15 text-warning border border-warning/35 justify-self-start">{t("staff.pendingApproval")}</p>}
      <button className="btn-secondary btn-sm justify-self-start">
        <KeyRound size={13} /> {effect === "allow" ? t("staff.grantAllow") : t("staff.grantDeny")}
      </button>
    </form>
  );
}

function EffectiveList({ permissions, roles }: { permissions: EffectivePermissionDto[]; roles: RoleDto[] }) {
  const t = useT();
  const roleName = useRoleName();
  const byKey = new Map(permissions.map((p) => [p.key as string, p]));
  const byId = new Map(roles.map((r) => [r.id, r]));
  const groups = PERMS_BY_GROUP.map(({ group, perms }) => ({ group, held: perms.filter((p) => byKey.has(p.key)) })).filter((g) => g.held.length > 0);
  if (groups.length === 0) return <p className="text-xs text-muted">—</p>;
  return (
    <div className="grid sm:grid-cols-2 gap-2">
      {groups.map(({ group, held }) => (
        <div key={group} className="rounded-xl border border-line/70 p-2.5">
          <div className="text-[11px] uppercase tracking-wider text-muted font-bold mb-1">{t(`perm.groups.${group}`)}</div>
          <ul className="grid gap-1 text-xs">
            {held.map((p) => {
              const e = byKey.get(p.key)!;
              return (
                <li key={p.key} className="flex flex-wrap gap-x-1.5">
                  <Check size={12} className="text-primary mt-0.5 shrink-0" />
                  <span className="text-white">{t(`perm.${p.key}`)}</span>
                  <span className="text-muted">
                    {e.games ? <ScopeText games={e.games} /> : null}
                    {e.expiresAt ? ` · ${t("staff.expires", { time: when(e.expiresAt) })}` : ""}
                    {" · "}
                    {e.sources.map((s) => (s === "grant" ? t("staff.sourceGrant") : roleName(byId.get(s), s))).join(", ")}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}

// ───────────────────────────── roles & permission manager ─────────────────────────────

function Roles({ guard, roles, reload, error }: { guard: Guard; roles: RoleDto[] | null; reload(): void; error: unknown }) {
  const t = useT();
  const roleName = useRoleName();
  const staff = useStaff();
  const canEdit = staff.access.isOwner;
  const [editing, setEditing] = useState<RoleDto | "new" | null>(null);
  if (!roles) return error ? <ErrorText error={error} /> : <Spinner />;
  return (
    <div className="grid gap-3">
      {canEdit && (
        <button className="btn-secondary btn-sm justify-self-start" onClick={() => setEditing("new")}>
          <Plus size={14} /> {t("staff.newRole")}
        </button>
      )}
      <ul className="grid sm:grid-cols-2 xl:grid-cols-3 gap-2">
        {roles.map((r) => {
          const desc = r.description ?? (r.builtin ? t(`roles.${r.id}.description`) : "");
          return (
            <li key={r.id} className="card p-3.5 grid gap-1.5 text-sm content-start">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-black text-white">{roleName(r)}</span>
                <Pill tone={r.id === "owner" ? "gold" : r.builtin ? "muted" : "accent"}>{r.id === "owner" ? t("staff.ownerOnly") : r.builtin ? t("staff.template") : t("staff.custom")}</Pill>
              </div>
              {desc && <p className="text-xs text-text-2 leading-relaxed">{desc}</p>}
              <div className="text-xs text-muted flex flex-wrap gap-x-3">
                <span>{t("staff.members", { count: r.members })}</span>
                <span>{r.permissions ? t("staff.selected", { count: r.permissions.length, total: PERMISSIONS.length }) : t("staff.allGames")}</span>
                {r.id !== "owner" && <span>{t("staff.limitsValue", { days: r.maxSuspendDays ?? "∞", hours: r.maxMuteHours ?? "∞" })}</span>}
              </div>
              {canEdit && r.id !== "owner" && (
                <button className="btn-ghost btn-sm justify-self-start" onClick={() => setEditing(r)}>
                  {t("staff.editRole")}
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {editing && (
        <RoleEditor
          guard={guard}
          role={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            reload();
          }}
        />
      )}
    </div>
  );
}

/** The Permission Manager: grouped toggles, flags, limits. */
function RoleEditor({ guard, role, onClose, onSaved }: { guard: Guard; role: RoleDto | null; onClose(): void; onSaved(): void }) {
  const t = useT();
  const roleName = useRoleName();
  const [name, setName] = useState(role ? roleName(role) : "");
  const [description, setDescription] = useState(role?.description ?? "");
  const [perms, setPerms] = useState<Set<string>>(new Set(role?.permissions ?? []));
  const [maxSuspend, setMaxSuspend] = useState<string>(role ? String(role.maxSuspendDays ?? "") : "0");
  const [maxMute, setMaxMute] = useState<string>(role ? String(role.maxMuteHours ?? "") : "24");
  const [filter, setFilter] = useState("");
  const [error, setError] = useState<unknown>(null);
  const toggle = (k: string, on: boolean) => {
    const n = new Set(perms);
    if (on) n.add(k);
    else n.delete(k);
    setPerms(n);
  };
  const lim = (v: string) => (v.trim() === "" ? null : Math.max(0, Math.floor(Number(v))));
  const save = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const body = { name: name.trim(), description: description.trim(), permissions: [...perms], maxSuspendDays: lim(maxSuspend), maxMuteHours: lim(maxMute) };
    guard(() => (role ? api("PUT", `/api/admin/roles/${role.id}`, body) : post("/api/admin/roles", body)))
      .then(onSaved)
      .catch((x: unknown) => setError(staffError(x)));
  };
  const archive = () => {
    if (!role || !window.confirm(t("staff.archiveConfirm"))) return;
    guard(() => api("DELETE", `/api/admin/roles/${role.id}`))
      .then(onSaved)
      .catch(setError);
  };
  const f = filter.trim().toLowerCase();
  return (
    <Modal open onClose={onClose} title={role ? t("staff.editRole") : t("staff.newRole")} wide>
      <form className="grid gap-3 text-sm" onSubmit={save}>
        <div className="grid sm:grid-cols-2 gap-2.5">
          <label>
            <span className="label">{t("staff.roleName")}</span>
            <input className="input" minLength={2} maxLength={40} required value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label>
            <span className="label">{t("staff.roleDescription")}</span>
            <input className="input" maxLength={200} value={description} onChange={(e) => setDescription(e.target.value)} />
          </label>
          <label>
            <span className="label">{t("staff.maxSuspend")}</span>
            <input className="input" type="number" min={0} max={3650} placeholder={t("staff.noLimit")} value={maxSuspend} onChange={(e) => setMaxSuspend(e.target.value)} />
          </label>
          <label>
            <span className="label">{t("staff.maxMute")}</span>
            <input className="input" type="number" min={0} max={87600} placeholder={t("staff.noLimit")} value={maxMute} onChange={(e) => setMaxMute(e.target.value)} />
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input className="input sm:max-w-xs" placeholder={t("common.search")} aria-label={t("common.search")} value={filter} onChange={(e) => setFilter(e.target.value)} />
          <span className="text-xs text-muted">{t("staff.selected", { count: perms.size, total: PERMISSIONS.length })}</span>
        </div>
        <div className="grid lg:grid-cols-2 gap-2.5">
          {PERMS_BY_GROUP.map(({ group, perms: list }) => {
            const visible = list.filter((p) => !f || p.key.includes(f) || t(`perm.${p.key}`).toLowerCase().includes(f));
            if (visible.length === 0) return null;
            const assignable = visible.filter((p) => !("ownerOnly" in p));
            return (
              <fieldset key={group} className="rounded-xl border border-line p-2.5 grid gap-1">
                <legend className="px-1 text-[11px] uppercase tracking-wider text-muted font-bold">{t(`perm.groups.${group as PermissionGroup}`)}</legend>
                <div className="flex gap-1.5 mb-1">
                  <button type="button" className="btn-ghost btn-sm" onClick={() => setPerms(new Set([...perms, ...assignable.map((p) => p.key)]))}>
                    {t("staff.selectGroup")}
                  </button>
                  <button type="button" className="btn-ghost btn-sm" onClick={() => setPerms(new Set([...perms].filter((k) => !visible.some((p) => p.key === k))))}>
                    {t("staff.clearGroup")}
                  </button>
                </div>
                {visible.map((p) => {
                  const ownerOnly = "ownerOnly" in p;
                  return (
                    <label key={p.key} className={`flex items-start gap-2 rounded-lg px-2 py-1.5 ${ownerOnly ? "opacity-55" : "hover:bg-surface-hover/50 cursor-pointer"}`}>
                      <input type="checkbox" className="mt-0.5 accent-[var(--color-primary)]" disabled={ownerOnly} checked={perms.has(p.key)} onChange={(e) => toggle(p.key, e.target.checked)} />
                      <span className="min-w-0">
                        <span className="text-white text-xs font-semibold">{t(`perm.${p.key}`)}</span>
                        <span className="block font-mono text-[10px] text-muted">{p.key}</span>
                        <span className="flex flex-wrap gap-1 mt-0.5">
                          {ownerOnly && <Pill tone="gold">{t("staff.ownerOnly")}</Pill>}
                          {"elevated" in p && <Pill tone="warning">{t("staff.elevated")}</Pill>}
                          {"scopable" in p && <Pill>{t("staff.scopable")}</Pill>}
                          {"planned" in p && <Pill>{t("staff.planned")}</Pill>}
                        </span>
                      </span>
                    </label>
                  );
                })}
              </fieldset>
            );
          })}
        </div>
        <ErrorText error={error} />
        <div className="flex flex-wrap gap-2">
          <button className="btn-primary">{t("staff.save")}</button>
          {role && !role.builtin && (
            <button type="button" className="btn-danger" onClick={archive}>
              <Trash2 size={14} /> {t("staff.archive")}
            </button>
          )}
        </div>
      </form>
    </Modal>
  );
}

function Compare({ roles }: { roles: RoleDto[] }) {
  const t = useT();
  const roleName = useRoleName();
  const list = roles.filter((r) => r.permissions);
  const [a, setA] = useState(list[0]?.id ?? "");
  const [b, setB] = useState(list[1]?.id ?? "");
  const ra = list.find((r) => r.id === a);
  const rb = list.find((r) => r.id === b);
  const permsA = new Set(ra?.permissions ?? []);
  const permsB = new Set(rb?.permissions ?? []);
  const diff = { onlyA: [...permsA].filter((x) => !permsB.has(x)), onlyB: [...permsB].filter((x) => !permsA.has(x)), both: [...permsA].filter((x) => permsB.has(x)) };
  const col = (title: string, keys: string[], tone: "primary" | "accent" | "muted") => (
    <div className="card p-3 grid gap-1 content-start">
      <div className="flex items-center gap-2">
        <Pill tone={tone}>{keys.length}</Pill>
        <span className="font-bold text-white text-sm">{title}</span>
      </div>
      <ul className="text-xs grid gap-0.5">
        {keys.map((k) => (
          <li key={k} className="text-text-2">
            {t(`perm.${k}`)}
          </li>
        ))}
      </ul>
    </div>
  );
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <GitCompare size={16} className="text-muted" />
        {[
          [a, setA],
          [b, setB],
        ].map(([v, set], i) => (
          <select key={i} className="input w-auto" value={v as string} onChange={(e) => (set as (x: string) => void)(e.target.value)} aria-label={t("staff.compare")}>
            {list.map((r) => (
              <option key={r.id} value={r.id}>
                {roleName(r)}
              </option>
            ))}
          </select>
        ))}
      </div>
      {ra && rb && diff.onlyA.length === 0 && diff.onlyB.length === 0 ? (
        <p className="text-sm text-muted">{t("staff.compareNone")}</p>
      ) : (
        ra &&
        rb && (
          <div className="grid md:grid-cols-3 gap-2">
            {col(t("staff.compareOnlyIn", { name: roleName(ra) }), diff.onlyA, "primary")}
            {col(t("staff.compareOnlyIn", { name: roleName(rb) }), diff.onlyB, "accent")}
            {col(t("staff.compareBoth"), diff.both, "muted")}
          </div>
        )
      )}
    </div>
  );
}

// ───────────────────────────── temporary privileges, approvals, activity ─────────────────────────────

function Temporary({ guard, roles }: { guard: Guard; roles: RoleDto[] }) {
  const t = useT();
  const roleName = useRoleName();
  const { data, error } = useLoad<{ items: StaffRow[] }>(guard, "/api/admin/staff");
  const byId = new Map(roles.map((r) => [r.id, r]));
  const rows = (data?.items ?? []).flatMap((m) => m.assignments.filter((a) => a.expiresAt).map((a) => ({ m, a })));
  if (!data) return error ? <ErrorText error={error} /> : <Spinner />;
  if (rows.length === 0) return <EmptyState icon={<Clock size={18} />}>{t("staff.temporaryEmpty")}</EmptyState>;
  return (
    <ul className="card divide-y divide-line/70 text-sm">
      {rows
        .sort((x, y) => (x.a.expiresAt ?? 0) - (y.a.expiresAt ?? 0))
        .map(({ m, a }) => (
          <li key={a.id} className="p-3 flex flex-wrap items-center gap-2">
            <UserName user={m.user} className="font-semibold text-white" />
            <Pill tone="warning">{roleName(byId.get(a.roleId), a.roleId)}</Pill>
            <span className="text-xs text-muted">
              <ScopeText games={a.games} /> · {t("staff.expires", { time: when(a.expiresAt!) })}
            </span>
          </li>
        ))}
    </ul>
  );
}

function Approvals({ guard, roles }: { guard: Guard; roles: RoleDto[] }) {
  const t = useT();
  const roleName = useRoleName();
  const myId = useSession((s) => s.me?.profile?.id);
  const { data, error, reload, setError } = useLoad<{
    items: Array<{ id: string; kind: string; payload: Record<string, unknown>; target: PublicUser | null; requestedBy: PublicUser | null; decidedBy: PublicUser | null; status: string; createdAt: number; expiresAt: number }>;
  }>(guard, "/api/admin/approvals");
  const byId = new Map(roles.map((r) => [r.id, r]));
  if (!data) return error ? <ErrorText error={error} /> : <Spinner />;
  if (data.items.length === 0) return <EmptyState icon={<ShieldAlert size={18} />}>{t("staff.approvalsEmpty")}</EmptyState>;
  const decide = (id: string, d: "approve" | "reject") =>
    guard(() => post(`/api/admin/approvals/${id}/${d}`, { note: "" }))
      .then(reload)
      .catch((e: unknown) => setError(staffError(e)));
  return (
    <div className="grid gap-2">
      <ErrorText error={error} />
      {data.items.map((a) => {
        const p = a.payload;
        const what =
          a.kind === "assign_role"
            ? roleName(byId.get(String(p["roleId"])), String(p["roleId"]))
            : a.kind === "grant_permission"
              ? t(`perm.${String(p["permission"])}`)
              : `${t("staff.twoPerson")}: ${String(p["twoPersonApproval"])} · ${String(p["elevatedModeMinutes"])}`;
        return (
          <div key={a.id} className="card p-3.5 grid gap-1.5 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <Pill tone={a.status === "pending" ? "warning" : a.status === "approved" ? "primary" : "muted"}>{t(`staff.approvalStatus.${a.status}`)}</Pill>
              <span className="font-bold text-white">{t(`staff.approvalKinds.${a.kind}`)}</span>
              <span className="text-text-2">{what}</span>
              {a.target && <UserName user={a.target} className="text-white" />}
            </div>
            <div className="text-xs text-muted">
              {t("staff.requestedBy", { name: a.requestedBy?.username ?? "—" })} · {when(a.createdAt)}
            </div>
            {a.status === "pending" && a.requestedBy?.id !== myId && a.target?.id !== myId && (
              <div className="flex gap-2">
                <button className="btn-primary btn-sm" onClick={() => decide(a.id, "approve")}>
                  <Check size={13} /> {t("staff.approve")}
                </button>
                <button className="btn-ghost btn-sm" onClick={() => decide(a.id, "reject")}>
                  <X size={13} /> {t("staff.reject")}
                </button>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function ActivityFeed({ guard, scope }: { guard: Guard; scope: "all" | "permissions" }) {
  const t = useT();
  const [actor, setActor] = useState("");
  const valid = /^u_[A-Za-z0-9]{16,32}$/.test(actor) ? actor : "";
  const { data, error } = useLoad<{ items: ActivityRow[] }>(guard, `/api/admin/staff-activity?scope=${scope}${valid ? `&actor=${valid}` : ""}`);
  return (
    <div className="grid gap-2.5">
      <input className="input sm:max-w-xs font-mono" placeholder={t("staff.activityBy")} aria-label={t("staff.activityBy")} value={actor} onChange={(e) => setActor(e.target.value.trim())} maxLength={40} />
      <ErrorText error={error} />
      {!data ? <Spinner /> : <ActivityList items={data.items} />}
    </div>
  );
}

function ActivityList({ items }: { items: ActivityRow[] | Array<Omit<ActivityRow, never>> }) {
  const t = useT();
  if (items.length === 0) return <p className="text-xs text-muted">{t("staff.activityEmpty")}</p>;
  return (
    <ul className="card divide-y divide-line/70 text-xs max-h-[28rem] overflow-y-auto">
      {items.map((h) => (
        <li key={h.id} className="px-3 py-2 flex flex-wrap gap-x-2 gap-y-0.5">
          <History size={12} className="text-muted mt-0.5" />
          <span className="font-bold text-white">{h.action}</span>
          <span className="text-muted">{t("admin.by", { name: h.actor?.username ?? "—" })}</span>
          {h.target && <span className="text-text-2">→ {h.target.username}</span>}
          {!h.target && h.targetType && <span className="text-muted">→ {h.targetType}</span>}
          <span className="ml-auto text-muted tabular-nums">{when(h.ts)}</span>
          {Object.keys(h.details).length > 0 && (
            <span className="basis-full font-mono text-[11px] text-text-2 break-all">
              {Object.entries(h.details)
                .filter(([, v]) => v !== null && v !== "")
                .map(([k, v]) => `${k}: ${typeof v === "string" ? v : JSON.stringify(v)}`)
                .join(" · ")}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

function StaffSecurity({ guard }: { guard: Guard }) {
  const t = useT();
  const { data, error, setError } = useLoad<{ config: { twoPersonApproval: boolean; elevatedModeMinutes: number } }>(guard, "/api/admin/staff-config");
  const [draft, setDraft] = useState<{ twoPersonApproval: boolean; elevatedModeMinutes: number } | null>(null);
  const [saved, setSaved] = useState<"saved" | "pending" | null>(null);
  const value = draft ?? data?.config ?? null;
  if (!value) return error ? <ErrorText error={error} /> : <Spinner />;
  return (
    <form
      className="card p-4 grid gap-3 max-w-lg"
      onSubmit={(e) => {
        e.preventDefault();
        setSaved(null);
        guard(() => api<{ pendingApproval?: string }>("PUT", "/api/admin/staff-config", value))
          .then((r) => setSaved(r.pendingApproval ? "pending" : "saved"))
          .catch(setError);
      }}
    >
      <label className="flex items-start gap-2.5 text-sm rounded-xl bg-surface-2 border border-line px-3.5 py-2.5 cursor-pointer">
        <input type="checkbox" className="mt-1 accent-[var(--color-primary)]" checked={value.twoPersonApproval} onChange={(e) => setDraft({ ...value, twoPersonApproval: e.target.checked })} />
        <span>
          <span className="font-semibold text-white">{t("staff.twoPerson")}</span>
          <span className="block text-xs text-muted mt-0.5">{t("staff.twoPersonHint")}</span>
        </span>
      </label>
      <label>
        <span className="label">{t("staff.elevatedMinutes")}</span>
        <input className="input w-28" type="number" min={5} max={60} value={value.elevatedModeMinutes} onChange={(e) => setDraft({ ...value, elevatedModeMinutes: Number(e.target.value) })} />
      </label>
      <ErrorText error={error} />
      <div className="flex items-center gap-2">
        <button className="btn-primary btn-sm">{t("staff.saveSettings")}</button>
        {saved === "saved" && <span className="chip bg-primary/15 text-primary">{t("admin.saved")}</span>}
        {saved === "pending" && <span className="chip bg-warning/15 text-warning">{t("staff.pendingApproval")}</span>}
      </div>
    </form>
  );
}

// ───────────────────────────── internal notes (player profile) ─────────────────────────────

export function PlayerNotes({ guard, userId }: { guard: Guard; userId: string }) {
  const t = useT();
  const myId = useSession((s) => s.me?.profile?.id);
  const isOwner = useStaff().access.isOwner;
  const { data, error, reload, setError } = useLoad<{ items: Array<{ id: string; body: string; author: PublicUser | null; createdAt: number; updatedAt: number }> }>(guard, `/api/admin/users/${userId}/notes`);
  const [body, setBody] = useState("");
  return (
    <section className="grid gap-2 rounded-2xl border border-line p-3.5">
      <h3 className="label">{t("admin.tabs.notes")}</h3>
      <ErrorText error={error} />
      <form
        className="grid sm:grid-cols-[1fr_auto] gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          guard(post(`/api/admin/users/${userId}/notes`, { body: body.trim() }))
            .then(() => {
              setBody("");
              reload();
            })
            .catch(setError);
        }}
      >
        <textarea className="input min-h-14 py-2" maxLength={1000} required placeholder={t("admin.notesPlaceholder")} aria-label={t("admin.notesPlaceholder")} value={body} onChange={(e) => setBody(e.target.value)} />
        <button className="btn-secondary btn-sm self-end">{t("admin.notesAdd")}</button>
      </form>
      {!data ? (
        <Spinner />
      ) : data.items.length === 0 ? (
        <p className="text-xs text-muted">{t("admin.notesEmpty")}</p>
      ) : (
        <ul className="grid gap-1.5 max-h-56 overflow-y-auto">
          {data.items.map((n) => (
            <li key={n.id} className="rounded-lg bg-surface-2 px-3 py-2 text-xs grid gap-0.5">
              <div className="flex flex-wrap gap-x-2 text-muted">
                <span className="text-text-2 font-semibold">{n.author?.username ?? "—"}</span>
                <span className="tabular-nums">{when(n.createdAt)}</span>
                {(n.author?.id === myId || isOwner) && (
                  <button className="ml-auto text-danger hover:underline" onClick={() => guard(() => api("DELETE", `/api/admin/users/${userId}/notes/${n.id}`)).then(reload).catch(setError)} aria-label={t("staff.revoke")}>
                    <Trash2 size={12} />
                  </button>
                )}
              </div>
              <p className="text-white whitespace-pre-wrap break-words">{n.body}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

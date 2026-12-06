import { useEffect, useState, type FormEvent } from "react";
import { Award, Link2, Monitor, Pencil, ShieldAlert, SlidersHorizontal, Trophy } from "lucide-react";
import { AVATAR_IDS, LIMITS, type GameType, type MatchHistoryDto, type PlayerStatsDto, type SessionDto } from "@croco/shared/client";
import { api, ApiError, get, post } from "../lib/api";
import { deleteFirebaseUser, linkGuestWithGoogle, reauthenticate } from "../lib/firebase";
import { useSession } from "../store/session";
import { useLocale, useT } from "../i18n";
import { Avatar, ErrorText, Section, StatusDot, UserName } from "../components/ui";
import { GameBadgeIcon } from "../components/GameArt";

export default function Settings() {
  const t = useT();
  const { me, refresh, signOut, provider } = useSession();
  const { setLocale } = useLocale();
  const [sessions, setSessions] = useState<SessionDto[]>([]);
  const [history, setHistory] = useState<Array<{ ts: number; kind: string; country: string | null }>>([]);
  const [stats, setStats] = useState<PlayerStatsDto[]>([]);
  const [matches, setMatches] = useState<MatchHistoryDto[]>([]);
  const [error, setError] = useState<unknown>(null);
  const [confirmText, setConfirmText] = useState("");
  const [password, setPassword] = useState("");
  const [newName, setNewName] = useState<string | null>(null);
  const [nameSaved, setNameSaved] = useState(false);

  useEffect(() => {
    void Promise.all([
      get<{ items: SessionDto[] }>("/api/me/sessions").then((r) => setSessions(r.items)),
      get<{ items: typeof history }>("/api/me/login-history").then((r) => setHistory(r.items)),
      get<{ items: PlayerStatsDto[] }>("/api/me/stats").then((r) => setStats(r.items.filter((s) => s.matches > 0))),
      get<{ items: MatchHistoryDto[] }>("/api/me/matches?limit=10").then((r) => setMatches(r.items)),
    ]).catch(setError);
  }, []);

  if (!me?.profile) return null;
  const profile = me.profile;

  const totalMatches = stats.reduce((a, s) => a + s.matches, 0);
  const totalWins = stats.reduce((a, s) => a + s.wins, 0);
  const winRate = totalMatches > 0 ? Math.round((totalWins / totalMatches) * 100) : 0;
  const bestRating = stats.length > 0 ? Math.max(...stats.map((s) => s.rating)) : null;

  async function update(patch: Record<string, unknown>) {
    try {
      await api("PATCH", "/api/me/profile", patch);
      if (typeof patch["locale"] === "string") setLocale(patch["locale"] as "ka" | "en");
      await refresh();
    } catch (e) {
      setError(e);
    }
  }

  async function saveName(e: FormEvent) {
    e.preventDefault();
    const username = (newName ?? "").trim();
    if (!username || username === profile.username) return;
    setError(null);
    setNameSaved(false);
    try {
      await api("PATCH", "/api/me/profile", { username });
      await refresh();
      setNewName(null);
      setNameSaved(true);
    } catch (err) {
      setError(err);
    }
  }

  async function upgradeGuest() {
    setError(null);
    try {
      await linkGuestWithGoogle();
      await refresh();
    } catch (e) {
      const code = (e as { code?: string }).code ?? "";
      setError(code.includes("credential-already-in-use") ? "guest_link_in_use" : e);
    }
  }

  async function deleteAccount() {
    setError(null);
    try {
      await reauthenticate(provider === "password" ? password : undefined);
      await api("DELETE", "/api/me");
      await deleteFirebaseUser().catch(() => undefined);
      await signOut();
    } catch (e) {
      setError(e instanceof ApiError ? e : "recent_auth_required");
    }
  }

  return (
    <div className="grid grid-cols-1 gap-5 fade-in max-w-4xl mx-auto w-full">
      <ErrorText error={error} />

      {me.account.guest && (
        <section className="notice-pill py-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-[15px] font-bold text-text">{t("settings.guestTitle")}</h2>
            <p className="text-[13px] text-text-2 mt-0.5 leading-relaxed">{t("settings.guestBody")}</p>
          </div>
          <button className="btn-primary shrink-0" onClick={() => void upgradeGuest()}>
            <Link2 size={15} /> {t("settings.guestLink")}
          </button>
        </section>
      )}

      {/* Who you are and how you have played */}
      <section className="ledger-sheet" aria-labelledby="profile-name">
        <div className="p-5 sm:p-6 border-b border-line flex flex-wrap items-center gap-4">
          <Avatar id={profile.avatar} size={64} ring={profile.badges.admin ? "gold" : "none"} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 min-w-0">
              <h1 id="profile-name" className="profile-name type-display min-w-0">
                <UserName user={profile} className="flex-wrap gap-y-1 max-w-full" />
              </h1>
              <button
                type="button"
                className="btn-secondary btn-sm"
                onClick={() => {
                  const field = document.getElementById("settings-username");
                  field?.scrollIntoView({ behavior: "smooth", block: "center" });
                  field?.focus({ preventScroll: true });
                }}
              >
                <Pencil size={14} /> {t("settings.changeName")}
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-text-2 mt-2">
              <span className={`inline-flex items-center gap-1.5 font-semibold ${profile.showOnline ? "text-lime" : "text-text-2"}`}>
                <StatusDot status={profile.showOnline ? "online" : "offline"} />
                {profile.showOnline ? t("friends.status.online") : t("friends.status.offline")}
              </span>
              <span className="min-w-0 break-all">
                {t("settings.playerId")}: <span className="type-code text-text">{profile.id}</span>
              </span>
            </div>
          </div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-px bg-line">
          {[
            { label: t("ui.totalMatches"), value: totalMatches },
            { label: t("ui.totalWins"), value: totalWins },
            { label: t("ui.winRate"), value: `${winRate}%` },
            { label: t("ui.bestRating"), value: bestRating !== null ? bestRating.toLocaleString() : "—" },
          ].map((k) => (
            <div key={k.label} className="p-3.5 sm:p-4 bg-surface">
              <div className="text-[13px] font-semibold text-text-2">{k.label}</div>
              <div className="stat-value tabular-nums mt-1">{k.value}</div>
            </div>
          ))}
        </div>
      </section>

      {/* Ratings and recent matches */}
      <Section title={t("settings.stats")} icon={<Trophy size={16} />}>
        {stats.length === 0 ? (
          <p className="text-sm text-text-2">{t("leaderboard.empty")}</p>
        ) : (
          <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-px bg-line border border-line rounded-control overflow-hidden text-sm">
            {stats.map((s) => {
              const wr = s.matches > 0 ? Math.round((s.wins / s.matches) * 100) : 0;
              return (
                <li key={s.gameType} className="bg-surface p-3 flex items-center gap-3">
                  <GameBadgeIcon game={s.gameType as GameType} size={20} />
                  <div className="min-w-0 flex-1">
                    <div className="font-bold text-text truncate">{t(`games.${s.gameType}.name`)}</div>
                    <div className="text-[13px] text-text-2 tabular-nums">{t("leaderboard.record", { wins: s.wins, matches: s.matches, rate: wr })}</div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-extrabold text-text tabular-nums">{s.rating.toLocaleString()}</div>
                    {s.rank && <div className="text-xs font-bold text-gold tabular-nums">{t("leaderboard.place", { n: s.rank })}</div>}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {matches.length > 0 && (
          <div className="mt-5 pt-4 border-t border-line">
            <h3 className="form-section-title flex items-center gap-2 mb-2.5">
              <Award size={16} className="text-gold" /> {t("settings.matches")}
            </h3>
            <ul className="divide-y divide-line border border-line rounded-control overflow-hidden text-sm">
              {matches.map((m) => (
                <li key={m.matchId} className="flex items-center justify-between gap-3 bg-surface px-3.5 py-2.5">
                  <span className="flex items-center gap-2.5 font-semibold text-text min-w-0">
                    <GameBadgeIcon game={m.gameType as GameType} size={18} />
                    <span className="truncate">{t(`games.${m.gameType}.name`)}</span>
                    <span className="text-text-2 font-normal tabular-nums shrink-0">
                      {m.placement}/{m.players}
                    </span>
                  </span>
                  <span className="flex items-center gap-3 shrink-0 tabular-nums">
                    <span className="text-[13px] text-text-2">{new Date(m.finishedAt).toLocaleDateString()}</span>
                    <span className={`font-bold min-w-9 text-right ${m.ratingDelta && m.ratingDelta > 0 ? "text-lime" : m.ratingDelta && m.ratingDelta < 0 ? "text-danger" : "text-muted"}`}>
                      {m.ratingDelta === null ? "—" : m.ratingDelta > 0 ? `+${m.ratingDelta}` : m.ratingDelta}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Section>

      {/* Name, avatar, language, presence */}
      <Section title={t("settings.profile")} icon={<SlidersHorizontal size={16} />}>
        <div className="grid grid-cols-1 gap-4">
          <form className="grid grid-cols-1 gap-1.5" onSubmit={(e) => void saveName(e)}>
            <label className="label" htmlFor="settings-username">
              {t("settings.username")}
            </label>
            <div className="flex gap-2 max-w-md min-w-0">
              <input
                id="settings-username"
                className="input"
                value={newName ?? profile.username}
                minLength={LIMITS.username.min}
                maxLength={LIMITS.username.max}
                autoComplete="nickname"
                onChange={(e) => {
                  setNewName(e.target.value);
                  setNameSaved(false);
                }}
              />
              <button className="btn-primary shrink-0" disabled={newName === null || newName.trim() === profile.username || newName.trim().length < LIMITS.username.min}>
                {t("common.save")}
              </button>
            </div>
            <p className={`text-[13px] ${nameSaved ? "text-lime font-semibold" : "text-text-2"}`} role={nameSaved ? "status" : undefined}>
              {nameSaved ? t("settings.usernameSaved") : t("settings.usernameHint")}
            </p>
          </form>
          <div>
            <span className="label">{t("settings.avatar")}</span>
            <div className="grid grid-cols-6 sm:grid-cols-12 gap-2 panel-inset p-3 justify-items-center">
              {AVATAR_IDS.map((id, i) => (
                <button
                  key={id}
                  type="button"
                  className={`rounded-full p-0.5 transition-transform hover:scale-105 ${profile.avatar === id ? "ring-2 ring-primary bg-primary/15" : ""}`}
                  onClick={() => void update({ avatar: id })}
                  aria-pressed={profile.avatar === id}
                  aria-label={`${t("settings.avatar")} ${i + 1}`}
                >
                  <Avatar id={id} size={36} />
                </button>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap gap-5 items-center pt-1">
            <div>
              <span className="label">{t("settings.language")}</span>
              <div className="flex gap-1.5">
                {(["ka", "en"] as const).map((l) => (
                  <button key={l} type="button" aria-pressed={profile.locale === l} className={profile.locale === l ? "btn-primary" : "btn-secondary"} onClick={() => void update({ locale: l })}>
                    {l === "ka" ? "ქართული" : "English"}
                  </button>
                ))}
              </div>
            </div>
            <label className="check-row self-end">
              <input type="checkbox" checked={profile.showOnline} onChange={(e) => void update({ showOnline: e.target.checked })} />
              <span>{t("settings.showOnline")}</span>
            </label>
          </div>
        </div>
      </Section>

      {/* Signed-in devices and sign-in history */}
      <Section
        title={t("settings.sessions")}
        icon={<Monitor size={16} />}
        action={
          <button className="btn-secondary btn-sm !text-danger" onClick={() => void post("/api/me/sessions/revoke-all").then(() => signOut()).catch(setError)}>
            {t("settings.revokeAll")}
          </button>
        }
      >
        <ul className="divide-y divide-line border border-line rounded-control overflow-hidden text-sm">
          {sessions.map((s) => (
            <li key={s.id} className={`flex flex-wrap items-center gap-x-2 gap-y-1 bg-surface px-3.5 py-2.5 min-w-0 ${s.revoked ? "opacity-60" : ""}`}>
              <span className="font-semibold text-text min-w-0 break-words">{s.device}</span>
              <span className="text-[13px] text-text-2 tabular-nums">
                {s.provider}, {s.country ?? "—"}, {new Date(s.lastSeenAt).toLocaleString()}
              </span>
              {s.current && <span className="chip bg-primary/14 text-primary border border-primary/35">{t("settings.current")}</span>}
              {!s.current && !s.revoked && (
                <button
                  className="btn-ghost btn-sm ml-auto text-danger"
                  onClick={() => void post("/api/me/sessions/revoke", { sessionId: s.id }).then(() => setSessions((x) => x.map((y) => (y.id === s.id ? { ...y, revoked: true } : y)))).catch(setError)}
                >
                  {t("settings.revoke")}
                </button>
              )}
            </li>
          ))}
        </ul>
        {history.length > 0 && (
          <>
        <h3 className="form-section-title mt-5 mb-2.5">{t("settings.history")}</h3>
        <ul className="grid grid-cols-1 gap-1.5 text-[13px] text-text-2 panel-inset p-3 max-h-44 overflow-y-auto" tabIndex={0} aria-label={t("settings.history")}>
          {history.map((h, i) => (
            <li key={i} className="tabular-nums flex flex-wrap gap-x-3">
              <span>{new Date(h.ts).toLocaleString()}</span>
              <span className="text-text">{h.kind}</span>
              <span>{h.country ?? "—"}</span>
            </li>
          ))}
        </ul>
          </>
        )}
      </Section>

      {/* Deleting the account */}
      <section className="card admin-danger-zone p-4 sm:p-5" aria-labelledby="danger-title">
        <div className="flex items-center gap-2 mb-3">
          <ShieldAlert size={18} className="text-danger shrink-0" />
          <h2 id="danger-title" className="section-card-title">{t("settings.danger")}</h2>
        </div>
        <p className="text-sm text-text-2 mb-3 max-w-prose">{t("settings.deleteBody")}</p>
        <div className="grid sm:grid-cols-2 gap-2.5">
          <input className="input type-code" placeholder={t("settings.deleteConfirm")} value={confirmText} onChange={(e) => setConfirmText(e.target.value)} aria-label={t("settings.deleteConfirm")} autoComplete="off" spellCheck={false} />
          {provider === "password" && <input className="input" type="password" autoComplete="current-password" placeholder={t("auth.password")} aria-label={t("auth.password")} value={password} onChange={(e) => setPassword(e.target.value)} />}
        </div>
        <button className="btn-danger mt-3" disabled={confirmText !== "DELETE"} onClick={() => void deleteAccount()}>
          {t("settings.delete")}
        </button>
      </section>
    </div>
  );
}

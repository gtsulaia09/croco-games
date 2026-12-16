import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router";
import { ArrowLeft, Eye, Globe, Info, KeyRound, Lock, Mail, Plus, RefreshCw, Search, Users } from "lucide-react";
import { isVisibleGame } from "../lib/availability";
import { allowedSeatCounts, BOT_DIFFICULTIES, GAME_CATALOG, isGameType, type GameType, type RoomSummary } from "@corpo/shared/client";
import { ApiError, get, post } from "../lib/api";
import { optionKey, useT } from "../i18n";
import { Avatar, EmptyState, ErrorText, Modal, Spinner, UserName } from "../components/ui";
import { GameBadgeIcon } from "../components/GameArt";
import { defaultOptions, GAME_OPTIONS } from "../games/options";
import { pokerOptionsIssue } from "../games/gameOptions/poker";
import { ChatPanel } from "../components/ChatPanel";
import { useGameChat } from "../hooks/useGameChat";
import { useSession } from "../store/session";

const FILTERS = ["all", "public", "password", "invite", "waiting", "active", "seats"] as const;

export default function Rooms() {
  const { gameType } = useParams();
  if (!isGameType(gameType) || !isVisibleGame(gameType)) return <Navigate to="/" replace />;
  return <RoomBrowser game={gameType} />;
}

function SeatBlocks({ occupied, max }: { occupied: number; max: number }) {
  const count = Math.min(Math.max(1, max), 6);
  const filled = Math.round((occupied / Math.max(1, max)) * count);
  const full = occupied >= max;
  return (
    <span className="hidden sm:inline-flex items-center gap-0.5" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <span
          key={i}
          className={`w-1.5 h-2.5 rounded-[1px] ${
            i < filled ? (full ? "bg-danger" : "bg-primary") : "bg-surface-3 border border-line-strong"
          }`}
        />
      ))}
    </span>
  );
}

function RoomBrowser({ game }: { game: GameType }) {
  const t = useT();
  const navigate = useNavigate();
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("all");
  const [q, setQ] = useState("");
  const [rooms, setRooms] = useState<RoomSummary[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [creating, setCreating] = useState(false);
  const [passwordFor, setPasswordFor] = useState<RoomSummary | null>(null);
  const [detailsFor, setDetailsFor] = useState<RoomSummary | null>(null);
  const [inviteOpen, setInviteOpen] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const params = new URLSearchParams({ gameType: game, filter, limit: "50" });
      if (q.trim().length >= 1) params.set("q", q.trim());
      setRooms((await get<{ items: RoomSummary[] }>(`/api/rooms?${params}`)).items);
    } catch (e) {
      setError(e);
      setRooms([]);
    }
  }, [game, filter, q]);

  useEffect(() => {
    void load();
  }, [load]);

  async function join(room: RoomSummary, opts: { password?: string; asSpectator?: boolean } = {}) {
    try {
      await post(`/api/rooms/${room.id}/join`, opts);
      navigate(`/room/${room.id}`);
    } catch (e) {
      if (e instanceof ApiError && e.code === "room_password_invalid" && !passwordFor) setPasswordFor(room);
      else if (e instanceof ApiError && e.code === "already_in_room") setError(e);
      else throw e;
    }
  }

  return (
    <div className="grid grid-cols-1 gap-5 fade-in">
      <header className="doc-head">
        <div className="doc-head-main">
          <div className="doc-kicker">
            <Link to="/" className="inline-flex items-center gap-1 text-text-2 hover:text-text transition-colors">
              <ArrowLeft size={12} /> {t("rooms.backToGames")}
            </Link>
            <span className="text-line-strong" aria-hidden="true">/</span>
            <span className="inline-flex items-center gap-1.5">
              <GameBadgeIcon game={game} size={14} /> {t(`games.${game}.tag`)}
            </span>
          </div>
          <h1 className="truncate">{t("rooms.title", { game: t(`games.${game}.name`) })}</h1>
          <p className="doc-head-sub">{t(`games.${game}.desc`)}</p>
        </div>
        <div className="doc-head-actions">
          <button className="btn-secondary btn-sm" onClick={() => void load()} aria-label={t("common.refresh")} title={t("common.refresh")}>
            <RefreshCw size={14} /> <span className="hidden sm:inline">{t("common.refresh")}</span>
          </button>
        </div>
      </header>

      {/* The two ways to start: a clear, large call to action on every screen size */}
      <section className="rooms-cta" aria-label={t("rooms.ctaTitle")}>
        <div className="rooms-cta-text">
          <h2>{t("rooms.ctaTitle")}</h2>
          <p>{t("rooms.ctaText")}</p>
        </div>
        <div className="rooms-cta-actions">
          <button className="btn-primary btn-lg rooms-cta-create" onClick={() => setCreating(true)}>
            <Plus size={18} strokeWidth={2.6} /> {t("rooms.create")}
          </button>
          <button className="btn-secondary btn-lg" onClick={() => setInviteOpen(true)}>
            <KeyRound size={16} /> {t("rooms.joinWithCode")}
          </button>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_340px] 2xl:grid-cols-[minmax(0,1fr)_380px] items-start">
        <div className="grid grid-cols-1 gap-3.5 min-w-0">
          <ErrorText error={error} />

          {/* Unified Server Directory Ledger (Toolbar + Table) */}
          <div className="ledger-sheet overflow-x-auto">
            <div className="p-3 bg-bg-elevated border-b border-line flex flex-wrap gap-2.5 items-center justify-between">
              <div className="relative w-full sm:w-60">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
                <input
                  className="input pl-8.5 h-8.5 text-xs"
                  placeholder={t("rooms.searchPlaceholder")}
                  value={q}
                  maxLength={40}
                  onChange={(e) => setQ(e.target.value)}
                  aria-label={t("common.search")}
                />
              </div>
              <div className="seg-bar max-w-full overflow-x-auto [scrollbar-width:none]" role="tablist">
                {FILTERS.map((f) => (
                  <button
                    key={f}
                    role="tab"
                    aria-selected={filter === f}
                    className="seg-pill !h-7 !px-2.5 shrink-0"
                    onClick={() => setFilter(f)}
                  >
                    {t(`rooms.filters.${f}`)}
                  </button>
                ))}
              </div>
            </div>

            {rooms === null ? (
              <Spinner />
            ) : rooms.length === 0 ? (
              <EmptyState icon={<Users size={18} />}>{t("rooms.empty")}</EmptyState>
            ) : (
              <>
                <ul className="xl:hidden divide-y divide-line">
                  {rooms.map((r) => {
                    const full = r.players >= r.maxPlayers;
                    return (
                      <li key={r.id} className="flex items-center gap-3 px-3.5 py-3 hover:bg-surface-2/60 transition-colors">
                        <RoomAccessIcon room={r} />
                        <button type="button" className="min-w-0 flex-1 text-left rounded-[3px]" onClick={() => setDetailsFor(r)} aria-label={`${r.name} · ${t("rooms.details")}`}>
                          <span className="block font-bold text-text truncate">{r.name}</span>
                          <span className="flex items-center gap-1.5 text-[11.5px] text-muted mt-0.5 min-w-0">
                            <span className="truncate">{r.host.username}</span>
                            <span aria-hidden="true">·</span>
                            <span className={`font-mono tabular-nums font-bold shrink-0 ${full ? "text-danger" : "text-text-2"}`}>
                              {r.players}/{r.maxPlayers}
                            </span>
                            {r.phase === "playing" && <span className="text-gold font-semibold shrink-0">· {t("rooms.status.playing")}</span>}
                            {r.spectators > 0 && (
                              <span className="inline-flex items-center gap-0.5 shrink-0 font-mono">
                                · <Eye size={11} /> {r.spectators}
                              </span>
                            )}
                          </span>
                        </button>
                        {!full && r.phase === "waiting" ? (
                          <button className="btn-primary btn-sm shrink-0" onClick={() => (r.hasPassword ? setPasswordFor(r) : void join(r).catch(setError))}>
                            {t("rooms.join")}
                          </button>
                        ) : r.allowSpectators ? (
                          <button className="btn-secondary btn-sm shrink-0" onClick={() => void join(r, { asSpectator: true }).catch(setError)}>
                            <Eye size={14} /> {t("rooms.spectate")}
                          </button>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>

                <table className="hidden xl:table w-full text-sm">
                  <thead className="bg-bg-elevated text-muted text-xs border-b border-line font-semibold">
                    <tr>
                      <th className="text-left px-3.5 py-2.5 w-10" aria-label={t("rooms.cols.access")} />
                      <th className="text-left px-3 py-2.5">{t("rooms.cols.name")}</th>
                      <th className="text-left px-3 py-2.5 hidden md:table-cell">{t("rooms.cols.host")}</th>
                      <th className="text-left px-3 py-2.5">{t("rooms.cols.players")}</th>
                      <th className="text-left px-3 py-2.5 hidden sm:table-cell">{t("rooms.cols.status")}</th>
                      <th className="text-left px-3 py-2.5 hidden 2xl:table-cell">{t("rooms.cols.stage")}</th>
                      <th className="px-3.5 py-2.5" />
                    </tr>
                  </thead>
                  <tbody>
                    {rooms.map((r) => {
                      const full = r.players >= r.maxPlayers;
                      return (
                        <tr key={r.id} className="table-row hover:bg-surface-2/65">
                          <td className="px-3.5 py-2.5">
                            <RoomAccessIcon room={r} />
                          </td>
                          <td className="px-3 py-2.5 max-w-0 w-full">
                            <div className="font-bold text-text truncate" title={r.name}>
                              {r.name}
                            </div>
                            <div className="text-[11px] text-muted md:hidden truncate">{r.host.username}</div>
                          </td>
                          <td className="px-3 py-2.5 hidden md:table-cell">
                            <div className="flex items-center gap-2 max-w-44 min-w-0">
                              <Avatar id={r.host.avatar} size={22} />
                              <UserName user={r.host} className="text-xs font-semibold text-text-2" />
                            </div>
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="flex items-center gap-2">
                              <span className="font-mono font-bold text-text tabular-nums text-xs">
                                {r.players}/{r.maxPlayers}
                              </span>
                              <SeatBlocks occupied={r.players} max={r.maxPlayers} />
                              {r.spectators > 0 && (
                                <span className="inline-flex items-center gap-1 text-muted font-mono text-[11px] tabular-nums">
                                  <Eye size={12} /> {r.spectators}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 hidden sm:table-cell">
                            <span
                              className={`chip border whitespace-nowrap ${
                                r.phase === "playing"
                                  ? "bg-gold/14 text-gold border-gold/35"
                                  : full
                                    ? "bg-danger/14 text-danger border-danger/35"
                                    : "bg-lime/14 text-lime border-lime/35"
                              }`}
                            >
                              {r.phase === "playing" ? t("rooms.status.playing") : full ? t("rooms.status.full") : t("rooms.status.waiting")}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 hidden 2xl:table-cell font-mono text-muted text-xs whitespace-nowrap">{r.stage ?? "—"}</td>
                          <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button className="btn-ghost btn-sm size-8 px-0" onClick={() => setDetailsFor(r)} title={t("rooms.details")} aria-label={t("rooms.details")}>
                                <Info size={14} />
                              </button>
                              {r.allowSpectators && (
                                <button className="btn-secondary btn-sm size-8 px-0" onClick={() => void join(r, { asSpectator: true }).catch(setError)} title={t("rooms.spectate")} aria-label={t("rooms.spectate")}>
                                  <Eye size={14} />
                                </button>
                              )}
                              {!full && r.phase === "waiting" && (
                                <button className="btn-primary btn-sm" onClick={() => (r.hasPassword ? setPasswordFor(r) : void join(r).catch(setError))}>
                                  {t("rooms.join")}
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </>
            )}
          </div>
        </div>

        {/* Game-isolated parlor chat ledger */}
        <GameChat game={game} />
      </div>

      <PasswordDialog room={passwordFor} onClose={() => setPasswordFor(null)} onJoin={(password) => join(passwordFor!, { password })} />
      <RoomDetailsDialog
        room={detailsFor}
        onClose={() => setDetailsFor(null)}
        onJoin={(r, asSpectator) => {
          setDetailsFor(null);
          if (!asSpectator && r.hasPassword) setPasswordFor(r);
          else void join(r, { asSpectator }).catch(setError);
        }}
      />
      <InviteCodeDialog open={inviteOpen} onClose={() => setInviteOpen(false)} onCode={(code) => navigate(`/invite/${encodeURIComponent(code)}`)} />
      <CreateRoomDialog game={game} open={creating} onClose={() => setCreating(false)} onCreated={(id) => navigate(`/room/${id}`)} />
    </div>
  );
}

/** Public / password / invite-only architectural stamp. */
function RoomAccessIcon({ room }: { room: RoomSummary }) {
  const t = useT();
  const [cls, label, Icon] =
    room.visibility === "invite"
      ? (["bg-accent/12 border-accent/35 text-accent", t("create.invite"), Mail] as const)
      : room.hasPassword
        ? (["bg-warning/12 border-warning/35 text-warning", t("rooms.filters.password"), Lock] as const)
        : (["bg-surface-2 border-line-strong text-text-2", t("create.public"), Globe] as const);
  return (
    <span className={`inline-flex size-7.5 shrink-0 rounded-[3px] border items-center justify-center ${cls}`} title={label} role="img" aria-label={label}>
      <Icon size={13} />
    </span>
  );
}

function GameChat({ game }: { game: GameType }) {
  const t = useT();
  const myUserId = useSession((s) => s.me?.profile?.id);
  const chat = useGameChat(game);
  const live = chat.status === "open";
  return (
    <div className="lg:sticky lg:top-18 h-[24rem] lg:h-[calc(100dvh-7rem)] min-h-80">
      <ChatPanel
        key={game}
        messages={chat.messages}
        enabled={live}
        myUserId={myUserId}
        chatGame={game}
        title={t("chat.gameTitle", { game: t(`games.${game}.name`) })}
        meta={
          <span className="chip bg-surface-3 border border-line-strong text-primary font-mono tabular-nums" title={t("chat.gameOnly")}>
            {live ? t("chat.online", { n: chat.online }) : t("chat.connecting")}
          </span>
        }
        disabledText={chat.status === "closed" ? t("chat.unavailable") : t("chat.connecting")}
        onSend={chat.send}
      />
      {chat.lastError === "rate_limited" && <p className="mt-1.5 text-[11px] text-warning">{t("errors.rate_limited")}</p>}
    </div>
  );
}

function RoomDetailsDialog({ room, onClose, onJoin }: { room: RoomSummary | null; onClose(): void; onJoin(room: RoomSummary, asSpectator: boolean): void }) {
  const t = useT();
  if (!room) return null;
  const full = room.players >= room.maxPlayers;
  return (
    <Modal open onClose={onClose} title={t("rooms.details")}>
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2.5 text-sm mb-5 panel-inset p-4">
        <dt className="text-muted text-xs">{t("rooms.cols.name")}</dt>
        <dd className="font-bold text-text break-words">{room.name}</dd>
        <dt className="text-muted text-xs">{t("rooms.cols.host")}</dt>
        <dd><UserName user={room.host} /></dd>
        <dt className="text-muted text-xs">{t("rooms.cols.players")}</dt>
        <dd className="font-mono tabular-nums font-semibold">{room.players}/{room.maxPlayers}</dd>
        <dt className="text-muted text-xs">{t("rooms.cols.access")}</dt>
        <dd>{t(`create.${room.visibility}`)}{room.hasPassword ? ` · ${t("rooms.filters.password")}` : ""}</dd>
        <dt className="text-muted text-xs">{t("rooms.cols.status")}</dt>
        <dd>{t(`rooms.status.${room.phase}`)}</dd>
        <dt className="text-muted text-xs">{t("rooms.cols.stage")}</dt>
        <dd className="font-mono">{room.stage ?? "—"}</dd>
      </dl>
      <div className="flex flex-wrap gap-2 justify-end">
        {room.allowSpectators && (
          <button className="btn-secondary" onClick={() => onJoin(room, true)}>
            <Eye size={14} /> {t("rooms.spectate")}
          </button>
        )}
        {!full && room.phase === "waiting" && (
          <button className="btn-primary" onClick={() => onJoin(room, false)}>
            {t("rooms.join")}
          </button>
        )}
      </div>
    </Modal>
  );
}

function InviteCodeDialog({ open, onClose, onCode }: { open: boolean; onClose(): void; onCode(code: string): void }) {
  const t = useT();
  const [raw, setRaw] = useState("");
  const extracted = raw.trim().replace(/^.*#\/invite\//, "").replace(/[^A-Za-z0-9_-]/g, "");
  return (
    <Modal open={open} onClose={onClose} title={t("rooms.joinWithCode")}>
      <form
        className="grid grid-cols-1 gap-3.5"
        onSubmit={(e) => {
          e.preventDefault();
          if (extracted.length >= 22) {
            onClose();
            onCode(extracted);
          }
        }}
      >
        <label className="label" htmlFor="invite-code-input">{t("rooms.enterInviteCode")}</label>
        <input id="invite-code-input" className="input font-mono" value={raw} onChange={(e) => setRaw(e.target.value)} maxLength={200} />
        <button className="btn-primary h-10.5" disabled={extracted.length < 22}>
          {t("rooms.join")}
        </button>
      </form>
    </Modal>
  );
}

function PasswordDialog({ room, onClose, onJoin }: { room: RoomSummary | null; onClose(): void; onJoin(password: string): Promise<void> }) {
  const t = useT();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<unknown>(null);
  return (
    <Modal open={Boolean(room)} onClose={onClose} title={t("rooms.passwordPrompt")}>
      <form
        className="grid grid-cols-1 gap-3.5"
        onSubmit={(e) => {
          e.preventDefault();
          onJoin(password).catch(setError);
        }}
      >
        <label className="label" htmlFor="room-password">{t("rooms.enterPassword")}</label>
        <input id="room-password" className="input" type="password" autoComplete="off" maxLength={64} value={password} onChange={(e) => setPassword(e.target.value)} />
        <ErrorText error={error} />
        <button className="btn-primary h-10.5" disabled={password.length < 1}>
          {t("rooms.join")}
        </button>
      </form>
    </Modal>
  );
}

function CreateRoomDialog({ game, open, onClose, onCreated }: { game: GameType; open: boolean; onClose(): void; onCreated(id: string): void }) {
  const t = useT();
  const info = GAME_CATALOG[game];
  const [form, setForm] = useState({
    name: "",
    visibility: "public" as "public" | "private" | "invite",
    password: "",
    maxPlayers: info.defaultPlayers,
    bots: 0,
    botDifficulty: "medium" as (typeof BOT_DIFFICULTIES)[number],
    turnSeconds: 30,
    allowSpectators: true,
    autoStart: false,
    chatEnabled: true,
    allowInvites: true,
  });
  const [gameConfig, setGameConfig] = useState<Record<string, unknown>>(() => defaultOptions(game));
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm((f) => ({ ...f, [k]: v }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    const pokerIssue = game === "holdem" || game === "omaha" ? pokerOptionsIssue(gameConfig) : null;
    if (pokerIssue) {
      setError(pokerIssue);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const body = { ...form, gameType: game, password: form.visibility === "private" || form.password ? form.password : undefined, gameConfig };
      if (!body.password) delete (body as { password?: string }).password;
      const res = await post<{ id: string }>("/api/rooms", body);
      onCreated(res.id);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  const players = allowedSeatCounts(game);
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t("create.title", { game: t(`games.${game}.name`) })}
      wide
      footer={
        <div className="grid grid-cols-1 gap-2.5">
          <ErrorText error={error} />
          <button type="submit" form="create-room-form" className="btn-primary btn-lg w-full" disabled={busy}>
            {t("create.submit")}
          </button>
        </div>
      }
    >
      <form id="create-room-form" onSubmit={(e) => void submit(e)} className="grid grid-cols-1 gap-4">
        <div className="panel-inset p-4 grid sm:grid-cols-2 gap-3">
          <div className="sm:col-span-2 text-xs font-bold text-primary">01 · {t("ui.roomBasics")}</div>
          <div className="sm:col-span-2">
            <label className="label" htmlFor="room-name">{t("create.name")}</label>
            <input id="room-name" className="input" required minLength={3} maxLength={40} value={form.name} onChange={(e) => set("name", e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="visibility">{t("create.visibility")}</label>
            <select id="visibility" className="input" value={form.visibility} onChange={(e) => set("visibility", e.target.value as typeof form.visibility)}>
              <option value="public">{t("create.public")}</option>
              <option value="private">{t("create.private")}</option>
              <option value="invite">{t("create.invite")}</option>
            </select>
          </div>
          {form.visibility !== "invite" && (
            <div>
              <label className="label" htmlFor="create-password">{t("create.password")}</label>
              <input id="create-password" className="input" type="password" autoComplete="new-password" minLength={8} maxLength={64} required={form.visibility === "private"} value={form.password} onChange={(e) => set("password", e.target.value)} />
            </div>
          )}
        </div>

        <div className="panel-inset p-4 grid sm:grid-cols-2 gap-3">
          <div className="sm:col-span-2 text-xs font-bold text-primary">02 · {t("ui.seatsAndTimer")}</div>
          <div>
            <label className="label" htmlFor="max-players">{t("create.maxPlayers")}</label>
            <select id="max-players" className="input" value={form.maxPlayers} onChange={(e) => set("maxPlayers", Number(e.target.value))}>
              {players.map((n) => (
                <option key={n} value={n}>{n}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="bots">{t("create.bots")}</label>
            <select id="bots" className="input" value={form.bots} onChange={(e) => set("bots", Number(e.target.value))}>
              {Array.from({ length: form.maxPlayers }, (_, n) => n).map((n) => (
                <option key={n} value={n}>{n}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="difficulty">{t("create.botDifficulty")}</label>
            <select id="difficulty" className="input" value={form.botDifficulty} onChange={(e) => set("botDifficulty", e.target.value as typeof form.botDifficulty)}>
              {BOT_DIFFICULTIES.map((d) => (
                <option key={d} value={d}>{t(`difficulty.${d}`)}</option>
              ))}
            </select>
          </div>
          {/* Mafia times each phase with its own timers (set in the room's role setup). */}
          {game !== "mafia" && (
            <div>
              <label className="label" htmlFor="turn">{t("create.turnSeconds")}</label>
              <input id="turn" className="input font-mono" type="number" min={10} max={120} value={form.turnSeconds} onChange={(e) => set("turnSeconds", Number(e.target.value))} />
            </div>
          )}
        </div>

        <div className="panel-inset p-4 grid sm:grid-cols-2 gap-2.5 text-sm">
          <div className="sm:col-span-2 text-xs font-bold text-primary">03 · {t("ui.roomRules")}</div>
          {(["allowSpectators", "autoStart", "chatEnabled", "allowInvites"] as const).map((k) => (
            <label key={k} className="flex items-center gap-2.5 rounded-[3px] bg-surface border border-line px-3 py-2.5 cursor-pointer hover:border-line-strong transition-colors">
              <input type="checkbox" className="accent-[var(--color-primary)]" checked={form[k]} onChange={(e) => set(k, e.target.checked)} />
              <span className="text-xs font-semibold text-text-2">
                {t(`create.${k === "allowSpectators" ? "spectators" : k === "chatEnabled" ? "chat" : k === "allowInvites" ? "invites" : "autoStart"}`)}
              </span>
            </label>
          ))}
        </div>

        <fieldset className="panel-inset p-4 grid sm:grid-cols-2 gap-3 min-w-0">
          <legend className="text-xs font-bold text-gold px-1">04 · {t("create.gameOptions")}</legend>
          {GAME_OPTIONS[game].map((opt) => (
            <div key={opt.key}>
              {opt.kind === "boolean" ? (
                <label className="flex items-center gap-2.5 text-xs font-semibold text-text-2 mt-4 rounded-[3px] bg-surface border border-line px-3 py-2.5 cursor-pointer hover:border-line-strong transition-colors">
                  <input type="checkbox" className="accent-[var(--color-primary)]" checked={Boolean(gameConfig[opt.key])} onChange={(e) => setGameConfig((g) => ({ ...g, [opt.key]: e.target.checked }))} />
                  {t(optionKey(game, "label", opt.key))}
                </label>
              ) : (
                <>
                  <label className="label" htmlFor={`opt-${opt.key}`}>{t(optionKey(game, "label", opt.key))}</label>
                  {opt.kind === "select" ? (
                    <>
                      <select
                        id={`opt-${opt.key}`}
                        className="input"
                        value={String(gameConfig[opt.key])}
                        onChange={(e) => setGameConfig((g) => ({ ...g, [opt.key]: typeof opt.default === "number" ? Number(e.target.value) : e.target.value }))}
                      >
                        {opt.options.map((v) => (
                          <option key={String(v)} value={String(v)}>{typeof v === "number" ? v : t(optionKey(game, "value", String(v)))}</option>
                        ))}
                      </select>
                      {opt.hints && <p className="mt-1.5 text-[11.5px] leading-snug text-muted">{t(optionKey(game, "hint", String(gameConfig[opt.key])))}</p>}
                    </>
                  ) : (
                    <input
                      id={`opt-${opt.key}`}
                      className="input font-mono"
                      type="number"
                      min={opt.min}
                      max={opt.max}
                      step={opt.step ?? 1}
                      value={Number(gameConfig[opt.key])}
                      onChange={(e) => setGameConfig((g) => ({ ...g, [opt.key]: Number(e.target.value) }))}
                    />
                  )}
                </>
              )}
            </div>
          ))}
        </fieldset>
      </form>
    </Modal>
  );
}

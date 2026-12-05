import { useCallback, useEffect, useRef, useState, type FormEvent, type RefObject } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { ArrowLeft, Bot, CheckCircle2, Clock, Copy, Crown, Eye, LogOut, Play, Search, Trophy, UserMinus, UserPlus, Users, VolumeX, Wifi, WifiOff } from "lucide-react";
import { BOT_DIFFICULTIES, WS_CLOSE, type FriendDto, type MatchResult, type PublicUser, type RoomSnapshot, type SeatInfo } from "@croco/shared/client";
import { get, post } from "../lib/api";
import { useRoom } from "../hooks/useRoom";
import { useSession } from "../store/session";
import { useT, type TFunction } from "../i18n";
import { Avatar, BotBadge, ErrorText, Modal, Spinner, StatusDot, UserName } from "../components/ui";
import { GAME_THEMES, GameBadgeIcon } from "../components/GameArt";
import { ChatPanel } from "../components/ChatPanel";
import { GameBoard } from "../games/GameBoard";
import { ChatWindow, GameChatContext, GameChatDock } from "../games/ui/gameChat";
import { GameStage } from "../games/ui/GameStage";
import { useUnread } from "../hooks/useUnread";
import { MatchResultsModal, type ResultRow } from "../components/MatchResultsModal";
import { GameClockStrip } from "../components/GameClock";
import { VoicePanel, VoiceQuickButton } from "../components/VoicePanel";
import { useVoice } from "../voice/store";

export function seatName(seats: SeatInfo[], seat: number, t: TFunction): string {
  const s = seats[seat];
  if (!s) return `#${seat + 1}`;
  if (s.occupant === "bot") return `${t("common.bot")} ${s.botName ?? ""}`;
  return s.user?.username ?? t("room.emptySeat");
}

function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => typeof window !== "undefined" && window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setMatches(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [query]);
  return matches;
}

/** Whether an element is on screen (false while it is hidden or not rendered). */
function useInView(ref: RefObject<HTMLElement | null>, mountKey: unknown): boolean {
  const [inView, setInView] = useState(true);
  useEffect(() => {
    const el = ref.current;
    if (!el) {
      setInView(false);
      return;
    }
    if (typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([entry]) => setInView(Boolean(entry?.isIntersecting)), { threshold: 0.15 });
    io.observe(el);
    return () => io.disconnect();
  }, [ref, mountKey]);
  return inView;
}

export default function RoomPage() {
  const { roomId = "" } = useParams();
  const t = useT();
  const navigate = useNavigate();
  const me = useSession((s) => s.me);
  const refresh = useSession((s) => s.refresh);
  const conn = useRoom(roomId, me?.profile?.id);
  const [desktopChat, setDesktopChat] = useState(true);
  const [chatWindow, setChatWindow] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [playersOpen, setPlayersOpen] = useState(false);
  /** The results popup opens for every finished match until it is dismissed. */
  const [dismissedMatch, setDismissedMatch] = useState<string | null>(null);
  const inMatch = conn.room?.phase === "playing" && Boolean(conn.game);
  const chatRef = useRef<HTMLDivElement>(null);
  const chatInView = useInView(chatRef, inMatch);
  const unread = useUnread(conn.chat, conn.you?.userId, inMatch ? chatWindow : chatInView);
  const toggleChatWindow = useCallback(() => setChatWindow((v) => !v), []);
  const wide = useMediaQuery("(min-width: 1024px)");
  const closeChatWindow = useCallback(() => setChatWindow(false), []);

  useEffect(() => {
    if (conn.closeCode === WS_CLOSE.roomClosed || conn.closeCode === WS_CLOSE.kicked) void refresh();
  }, [conn.closeCode, refresh]);

  // Voice chat: bound to this room's socket; leaving the page stops every track.
  const myId = conn.you?.userId;
  useEffect(() => {
    if (!myId) return;
    useVoice.getState().bind(roomId, myId, conn.voiceSignaling);
  }, [roomId, myId, conn.voiceSignaling]);
  useEffect(() => () => useVoice.getState().unbind(), [roomId]);
  const voiceRights = conn.you?.isHost ? { manageRoom: true, mute: true, remove: true } : (conn.you?.voice ?? null);
  const voiceKey = JSON.stringify(voiceRights);
  useEffect(() => {
    useVoice.getState().setRoom(conn.status === "closed" ? null : conn.voice, voiceKey === "null" ? null : (JSON.parse(voiceKey) as typeof voiceRights));
  }, [conn.voice, conn.status, voiceKey, myId]);

  if (!/^r_[A-Za-z0-9]{16,32}$/.test(roomId)) return <ErrorText error="not_found" />;

  const result = conn.result;
  const resultsPopup = result ? (
    <MatchResultsModal
      open={result.matchId !== dismissedMatch}
      onClose={() => setDismissedMatch(result.matchId)}
      rows={resultRows(result, conn.room?.seats ?? [], conn.you?.userId)}
      rated={result.rated}
      note={t("room.closedAfterMatch")}
    />
  ) : null;

  if (conn.status === "closed") {
    const finished = conn.closeCode === WS_CLOSE.roomClosed && Boolean(result);
    const key = conn.closeCode === WS_CLOSE.kicked ? "room.kicked" : conn.closeCode === WS_CLOSE.superseded ? "room.superseded" : finished ? "room.closedAfterMatch" : "room.closed";
    return (
      <>
        <div className="card p-8 text-center grid gap-4 max-w-md mx-auto mt-8 fade-in">
          <p className="text-base font-extrabold text-white">{t(key)}</p>
          <div className="flex flex-wrap justify-center gap-2">
            {result && (
              <button className="btn-secondary" onClick={() => setDismissedMatch(null)}>
                <Trophy size={15} /> {t("room.showResults")}
              </button>
            )}
            <Link to={conn.room ? `/games/${conn.room.gameType}` : "/"} className="btn-primary">
              {conn.room ? t("room.backToGames") : t("nav.dashboard")}
            </Link>
          </div>
        </div>
        {resultsPopup}
      </>
    );
  }
  if (!conn.room || !conn.you) return <Spinner label={t("room.connecting")} />;

  const room = conn.room;
  const you = conn.you;
  const playing = room.phase === "playing" && conn.game;

  async function leave() {
    if (playing && !window.confirm(t("room.leaveConfirm"))) return;
    await post(`/api/rooms/${room.id}/leave`).catch(() => undefined);
    await refresh();
    navigate(`/games/${room.gameType}`);
  }

  return (
    <div className={`grid grid-cols-1 fade-in ${playing ? "gap-2" : "gap-3 pb-20"}`}>
      {/* Room Top Bar (one compact row during a match, so the table keeps the screen) */}
      <div className={`card flex items-center border-line ${playing ? "room-bar-playing px-2.5 py-1.5 gap-2 flex-nowrap bg-surface/95" : "room-bar-lobby px-3.5 py-2.5 gap-2.5 flex-wrap"}`}>
        <Link to={`/games/${room.gameType}`} className="btn-ghost btn-sm size-8.5 px-0" aria-label={t("common.back")}>
          <ArrowLeft size={15} />
        </Link>
        <span className={playing ? "" : "page-hero-icon !size-9 !rounded-lg"}>
          <GameBadgeIcon game={room.gameType} size={playing ? 20 : 18} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 min-w-0">
            <h1 className={`truncate text-white ${playing ? "font-bold text-sm" : "font-bold text-sm sm:text-base"}`}>{room.name}</h1>
            <span className={`chip hidden sm:inline-flex ${GAME_THEMES[room.gameType].badgeClass}`}>{t(`games.${room.gameType}.name`)}</span>
          </div>
          <p className={`text-[11px] text-muted flex items-center gap-2 ${playing ? "flex-nowrap whitespace-nowrap overflow-hidden" : "flex-wrap"}`}>
            <span>{room.matchNumber > 0 ? t("room.match", { n: room.matchNumber }) : t("rooms.status.waiting")}</span>
            {room.spectators > 0 && (
              <span className="inline-flex items-center gap-1">
                <Eye size={11} /> {t("room.spectators", { count: room.spectators })}
              </span>
            )}
            {you.spectator && <span className="text-accent font-semibold">{t("room.spectating")}</span>}
          </p>
        </div>

        <div className="ml-auto flex items-center gap-1.5 shrink-0">
          <span className={`chip border ${conn.status === "open" ? "bg-primary/12 border-primary/35 text-primary" : "bg-warning/15 border-warning/35 text-warning"}`}>
            {conn.status === "open" ? <Wifi size={12} aria-label="online" /> : <WifiOff size={12} aria-label="offline" />}
            <span className="hidden sm:inline">{conn.status === "open" ? t("common.online") : t("room.reconnecting")}</span>
          </span>
          {/* Removing a player mid-match forfeits their seat, so only site admins (moderation) get it. */}
          {you.canManage && playing && me?.profile?.badges.admin && (
            <button className="btn-secondary btn-sm" onClick={() => setPlayersOpen(true)} aria-label={t("room.players")}>
              <Users size={14} /> <span className="hidden sm:inline">{t("room.players")}</span>
            </button>
          )}
          {(room.settings.allowInvites || you.canManage) && !you.spectator && (
            <button className="btn-secondary btn-sm" onClick={() => setInviteOpen(true)} aria-label={t("room.invite")}>
              <UserPlus size={14} /> <span className="hidden sm:inline">{t("room.invite")}</span>
            </button>
          )}
          <button className="btn-danger btn-sm" onClick={() => void leave()} aria-label={t("room.leave")}>
            <LogOut size={14} /> <span className="hidden sm:inline">{t("room.leave")}</span>
          </button>
        </div>
      </div>

      {conn.status === "reconnecting" && <div className="card p-2.5 text-xs font-semibold text-warning border-warning/40 bg-warning/10 text-center">{t("room.reconnecting")}</div>}
      {conn.lastError && <ErrorText error={conn.lastError} />}

      {playing ? (
        <GameChatContext.Provider value={{ open: chatWindow, unread, toggle: toggleChatWindow }}>
          <div className="min-w-0 grid gap-2">
            {conn.game!.clock && <GameClockStrip clock={conn.game!.clock} seats={room.seats} mySeat={you.spectator ? null : you.seat} />}
            <GameStage>
              <GameBoard gameType={room.gameType} view={conn.game!.view} deadline={conn.game!.deadline} mySeat={you.spectator ? null : you.seat} seats={room.seats} onAction={conn.act} />
            </GameStage>
          </div>
          {/* Floating chat button (+ voice mic) at the bottom-right; GameStage keeps room for it. */}
          <GameChatDock>
            <VoiceQuickButton />
          </GameChatDock>
          <ChatWindow open={chatWindow} onClose={closeChatWindow}>
            <ChatPanel
              messages={conn.chat}
              title={t("room.tableChat")}
              enabled={room.settings.chatEnabled}
              muted={you.muted}
              myUserId={you.userId}
              roomId={room.id}
              onClose={closeChatWindow}
              voice={conn.voice ? <VoicePanel /> : undefined}
              onSend={(text) => conn.send({ type: "chat.send", text })}
            />
          </ChatWindow>
        </GameChatContext.Provider>
      ) : (
        <div className={`min-w-0 grid grid-cols-1 gap-4 items-start ${desktopChat ? "lg:grid-cols-[minmax(0,1fr)_336px] 2xl:grid-cols-[minmax(0,1fr)_380px]" : ""}`}>
          <div className="min-w-0">
            <Lobby room={room} you={you} send={conn.send} />
          </div>
          <div
            ref={chatRef}
            id="room-chat"
            className={`block ${desktopChat ? "lg:block" : "lg:hidden"} scroll-mt-20 lg:sticky lg:top-19 h-[26rem] max-h-[70dvh] lg:max-h-none lg:h-[calc(100dvh-6rem)]`}
          >
            <ChatPanel
              messages={conn.chat}
              title={t("room.tableChat")}
              enabled={room.settings.chatEnabled}
              muted={you.muted}
              myUserId={you.userId}
              roomId={room.id}
              voice={conn.voice ? <VoicePanel /> : undefined}
              onSend={(text) => conn.send({ type: "chat.send", text })}
            />
          </div>
        </div>
      )}
      {!playing && (
        // Waiting room: the floating button shows / hides the chat column (wide screens) or
        // scrolls to the chat (phones, where it sits under the table).
        <GameChatContext.Provider value={{ open: wide ? desktopChat : false, unread, toggle: () => (wide ? setDesktopChat((v) => !v) : chatRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })) }}>
          <GameChatDock overWindow={false}>
            <VoiceQuickButton />
          </GameChatDock>
        </GameChatContext.Provider>
      )}
      <InviteDialog open={inviteOpen} onClose={() => setInviteOpen(false)} room={room} you={you} send={conn.send} />
      <PlayersDialog open={playersOpen} onClose={() => setPlayersOpen(false)} room={room} you={you} send={conn.send} />
      {resultsPopup}
    </div>
  );
}

/** Rows for the final-scores popup: every seat, bots by name, the viewer highlighted. */
function resultRows(result: MatchResult, seats: SeatInfo[], myUserId: string | undefined): ResultRow[] {
  return result.entries.map((e) => ({
    seat: e.seat,
    name: e.isBot ? (seats[e.seat]?.botName ?? "") : (e.username ?? "—"),
    isBot: e.isBot,
    you: Boolean(myUserId) && e.userId === myUserId,
    placement: e.placement,
    score: e.score,
    ratingDelta: result.rated ? (e.ratingDelta ?? null) : undefined,
  }));
}

type You = NonNullable<ReturnType<typeof useRoom>["you"]>;

/** During a match a site admin sitting at the table can remove players; a bot finishes the seat. */
function PlayersDialog({ open, onClose, room, you, send }: { open: boolean; onClose(): void; room: RoomSnapshot; you: You; send(m: Record<string, unknown>): void }) {
  const t = useT();
  return (
    <Modal open={open} onClose={onClose} title={t("room.players")}>
      <ul className="grid grid-cols-1 gap-2">
        {room.seats.map((s) => (
          <li key={s.seat} className="flex items-center gap-2.5 rounded-xl bg-surface-2 border border-line/70 px-3 py-2 text-sm">
            {s.occupant === "human" && s.user ? (
              <>
                <Avatar id={s.user.avatar} size={28} />
                <UserName user={s.user} you={s.user.id === you.userId} className="font-semibold" />
                {s.user.id !== you.userId && !s.user.badges.admin && (
                  <button
                    className="btn-ghost btn-sm ml-auto text-danger"
                    onClick={() => {
                      if (window.confirm(t("room.kickConfirm", { name: s.user!.username }))) send({ type: "room.kick", userId: s.user!.id });
                    }}
                  >
                    <UserMinus size={14} /> {t("room.kick")}
                  </button>
                )}
              </>
            ) : s.occupant === "bot" ? (
              <>
                <Bot size={18} className="text-accent" />
                <span className="font-semibold text-text-2">
                  {t("common.bot")} {s.botName}
                </span>
                <BotBadge difficulty={s.botDifficulty} />
              </>
            ) : (
              <span className="text-muted">{t("room.emptySeat")}</span>
            )}
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-muted">{t("room.kickDuringMatch")}</p>
    </Modal>
  );
}

function Lobby({ room, you, send }: { room: RoomSnapshot; you: You; send(m: Record<string, unknown>): void }) {
  const t = useT();
  const [difficulty, setDifficulty] = useState(room.settings.botDifficulty);
  const mySeat = you.seat !== null ? room.seats[you.seat] : undefined;
  const occupied = room.seats.filter((s) => s.occupant !== "empty").length;
  const teams = room.teams ?? null;
  const canMove = mySeat !== undefined && room.phase === "waiting";
  return (
    <div className="grid grid-cols-1 gap-4">
      <div className="card p-4 sm:p-6 grid grid-cols-1 gap-5 room-bar-lobby">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-line">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-primary mb-1">{t(`games.${room.gameType}.name`)}</p>
            <h2 className="font-bold text-base sm:text-lg text-white">{t("room.seats")}</h2>
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted mt-1">
              <span className="inline-flex items-center gap-1">
                <Clock size={12} /> {room.settings.turnSeconds}s
              </span>
              <span>·</span>
              <span>{t(`create.${room.visibility}`)}</span>
              {room.settings.allowSpectators && (
                <>
                  <span>·</span>
                  <span>{t("create.spectators")}</span>
                </>
              )}
            </div>
          </div>
          <span className="chip bg-primary/14 text-primary border border-primary/35 font-extrabold tabular-nums">
            {occupied} / {room.maxPlayers}
          </span>
        </div>

        {teams && (
          <p className="text-xs text-text-2 -mt-1">
            {t("teams.explain")}
          </p>
        )}
        <ul className={`grid grid-cols-1 sm:grid-cols-2 gap-3 ${room.maxPlayers > 4 ? "2xl:grid-cols-3" : ""}`}>
          {room.seats.map((s) => (
            <li
              key={s.seat}
              data-team={teams ? teams[s.seat] : undefined}
              className={`relative flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-2xl p-3 sm:p-3.5 border min-h-[4.5rem] min-w-0 transition-colors ${teams ? (teams[s.seat] === 0 ? "border-l-4 border-l-accent" : "border-l-4 border-l-gold") : ""} ${
                s.occupant === "empty"
                  ? "bg-surface-3/65 border-dashed border-line"
                  : s.ready
                    ? "bg-primary/9 border-primary/45 shadow-[inset_0_0_0_1px_rgba(34,229,155,0.12)]"
                    : "bg-surface-2/85 border-line"
              }`}
            >
              {teams && (
                <span className={`basis-full text-[11px] leading-none font-extrabold uppercase tracking-wider ${teams[s.seat] === 0 ? "text-accent" : "text-gold"}`}>
                  {t("teams.team", { team: teams[s.seat] === 0 ? "A" : "B" })}
                </span>
              )}
              {s.occupant === "human" && s.user ? (
                <>
                  <Avatar id={s.user.avatar} size={40} ring={s.ready ? "primary" : room.hostId === s.user.id ? "gold" : "none"} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm font-bold text-white min-w-0">
                      <UserName user={s.user} you={s.user.id === you.userId} className="flex-wrap gap-y-1 max-w-full" />
                      {room.hostId === s.user.id && (
                        <span className="chip bg-gold/15 text-gold border border-gold/40 h-5 px-1.5 shrink-0 order-first" title={t("room.host")} role="img" aria-label={t("room.host")}>
                          <Crown size={11} />
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 text-xs mt-0.5">
                      {!s.connected ? (
                        <span className="text-warning font-semibold">{t("room.disconnected")}</span>
                      ) : s.ready ? (
                        <span className="text-primary font-semibold inline-flex items-center gap-1">
                          <CheckCircle2 size={12} /> {t("room.ready")}
                        </span>
                      ) : (
                        <span className="text-muted">{t("room.notReady")}</span>
                      )}
                    </div>
                  </div>
                  {you.canManage && s.user.id !== you.userId && !s.user.badges.admin && (
                    <div className="flex gap-0.5 shrink-0 -mr-1">
                      {you.isHost && (
                        <button className="btn-ghost btn-sm size-8 [@media(pointer:coarse)]:size-9 px-0" title={t("room.makeHost")} aria-label={t("room.makeHost")} onClick={() => send({ type: "room.transferHost", userId: s.user!.id })}>
                          <Crown size={14} className="text-gold" />
                        </button>
                      )}
                      <button className="btn-ghost btn-sm size-8 [@media(pointer:coarse)]:size-9 px-0" title={t("room.mute")} aria-label={t("room.mute")} onClick={() => send({ type: "room.mute", userId: s.user!.id, muted: true })}>
                        <VolumeX size={14} />
                      </button>
                      <button className="btn-ghost btn-sm size-8 [@media(pointer:coarse)]:size-9 px-0 text-danger" title={t("room.kick")} aria-label={t("room.kick")} onClick={() => send({ type: "room.kick", userId: s.user!.id })}>
                        <UserMinus size={14} />
                      </button>
                    </div>
                  )}
                </>
              ) : s.occupant === "bot" ? (
                <>
                  <span className="size-10 rounded-full bg-surface-3 border border-accent/35 text-accent flex items-center justify-center shrink-0">
                    <Bot size={18} />
                  </span>
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-bold text-text-2 truncate">
                      {t("common.bot")} {s.botName}
                    </div>
                    <div className="mt-0.5">
                      <BotBadge difficulty={s.botDifficulty} />
                    </div>
                  </div>
                  {you.canManage && (
                    <button
                      className="btn-ghost btn-sm text-xs shrink-0 -mr-1 max-sm:size-9 max-sm:px-0"
                      onClick={() => send({ type: "room.removeBot", seat: s.seat })}
                      aria-label={t("room.removeBot")}
                      title={t("room.removeBot")}
                    >
                      <UserMinus size={14} className="sm:hidden" />
                      <span className="max-sm:hidden">{t("room.removeBot")}</span>
                    </button>
                  )}
                </>
              ) : (
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-2 text-sm text-muted px-0.5 flex-1 min-w-0">
                  <span className="size-10 shrink-0 rounded-full border border-dashed border-line-strong flex items-center justify-center text-xs font-bold">#{s.seat + 1}</span>
                  <span className="flex-1 min-w-[6rem]">{t("room.emptySeat")}</span>
                  {canMove && (
                    <button className="btn-secondary btn-sm text-xs shrink-0 ml-auto" onClick={() => send({ type: "room.seat", seat: s.seat })}>
                      {teams ? t("teams.joinTeam", { team: teams[s.seat] === 0 ? "A" : "B" }) : t("teams.sitHere")}
                    </button>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>

        <div className="flex flex-wrap gap-2.5 pt-3 border-t border-line items-center">
          {mySeat && (
            <button className={mySeat.ready ? "btn-secondary" : "btn-gold"} onClick={() => send({ type: "room.ready", ready: !mySeat.ready })}>
              <CheckCircle2 size={15} /> {mySeat.ready ? t("room.notReady") : t("room.ready")}
            </button>
          )}
          {you.canManage && (
            <span className="flex flex-wrap gap-2 min-w-0">
              <select className="input w-auto h-10 text-xs" value={difficulty} onChange={(e) => setDifficulty(e.target.value as typeof difficulty)} aria-label={t("create.botDifficulty")}>
                {BOT_DIFFICULTIES.map((d) => (
                  <option key={d} value={d}>{t(`difficulty.${d}`)}</option>
                ))}
              </select>
              <button className="btn-secondary" disabled={occupied >= room.maxPlayers} onClick={() => send({ type: "room.addBot", difficulty })}>
                <Bot size={15} /> {t("room.addBot")}
              </button>
            </span>
          )}
          {you.isHost && (
            <button className="btn-primary px-6 w-full sm:w-auto sm:ml-auto" onClick={() => send({ type: "room.start" })}>
              <Play size={15} className="fill-current" /> {t("room.start")}
            </button>
          )}
          {!you.isHost && <p className="text-xs text-muted sm:ml-auto basis-full sm:basis-auto">{t("room.waiting")}</p>}
        </div>
      </div>
    </div>
  );
}

/**
 * Invite to the table: friends (anyone at the table, if invites are allowed), any player found by
 * name and bots of a chosen skill level (the table's creator or a site admin), or a shareable link.
 */
function InviteDialog({ open, onClose, room, you, send }: { open: boolean; onClose(): void; room: RoomSnapshot; you: You; send(m: Record<string, unknown>): void }) {
  const t = useT();
  const [friends, setFriends] = useState<FriendDto[] | null>(null);
  const [invited, setInvited] = useState<Set<string>>(new Set());
  const [link, setLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<PublicUser[] | null>(null);
  const [difficulty, setDifficulty] = useState<(typeof BOT_DIFFICULTIES)[number]>(room.settings.botDifficulty);
  const freeSeats = room.seats.filter((s) => s.occupant === "empty").length;
  const seatedIds = new Set(room.seats.map((s) => s.user?.id).filter(Boolean));

  useEffect(() => {
    if (!open) return;
    get<{ items: FriendDto[] }>("/api/friends")
      .then((r) => setFriends(r.items))
      .catch(setError);
  }, [open]);

  function invite(userId: string) {
    setError(null);
    post("/api/invitations", { roomId: room.id, toUserId: userId })
      .then(() => setInvited((s) => new Set(s).add(userId)))
      .catch(setError);
  }

  async function search(e: FormEvent) {
    e.preventDefault();
    const q = query.trim();
    if (q.length < 2) return;
    setError(null);
    try {
      setFound((await get<{ items: PublicUser[] }>(`/api/users/search?q=${encodeURIComponent(q)}`)).items);
    } catch (err) {
      setError(err);
    }
  }

  const inviteButton = (userId: string) =>
    seatedIds.has(userId) ? (
      <span className="ml-auto shrink-0 text-xs text-muted">{t("room.atTable")}</span>
    ) : (
      <button className="btn-primary btn-sm ml-auto shrink-0" disabled={invited.has(userId)} onClick={() => invite(userId)}>
        {invited.has(userId) ? t("friends.invited") : t("friends.invite")}
      </button>
    );

  return (
    <Modal open={open} onClose={onClose} title={t("room.invite")}>
      <div className="grid grid-cols-1 gap-4">
        <section className="grid grid-cols-1 gap-2">
          <p className="label">{t("room.inviteFriends")}</p>
          {friends === null ? (
            <Spinner />
          ) : friends.length === 0 ? (
            <p className="text-sm text-muted">{t("friends.empty")}</p>
          ) : (
            <ul className="grid grid-cols-1 gap-2 max-h-60 overflow-y-auto">
              {friends.map((f) => (
                <li key={f.user.id} className="flex items-center gap-2.5 rounded-2xl bg-surface-2 border border-line/70 px-3 sm:px-3.5 py-2.5 text-sm min-w-0">
                  <StatusDot status={f.status} />
                  <Avatar id={f.user.avatar} size={28} />
                  <span className="min-w-0 flex-1">
                    <UserName user={f.user} className="font-semibold max-w-full" />
                    <span className="block text-[11.5px] text-muted">{t(`friends.status.${f.status}`)}</span>
                  </span>
                  {inviteButton(f.user.id)}
                </li>
              ))}
            </ul>
          )}
        </section>

        {you.canManage && (
          <section className="grid grid-cols-1 gap-2 border-t border-line pt-3">
            <p className="label">{t("room.invitePlayers")}</p>
            <form className="flex gap-2" onSubmit={(e) => void search(e)}>
              <input className="input" value={query} maxLength={40} placeholder={t("room.searchPlayer")} onChange={(e) => setQuery(e.target.value)} aria-label={t("room.searchPlayer")} />
              <button className="btn-secondary shrink-0" disabled={query.trim().length < 2}>
                <Search size={14} /> {t("common.search")}
              </button>
            </form>
            {found !== null &&
              (found.length === 0 ? (
                <p className="text-sm text-muted">{t("room.noPlayersFound")}</p>
              ) : (
                <ul className="grid grid-cols-1 gap-2 max-h-52 overflow-y-auto">
                  {found.map((u) => (
                    <li key={u.id} className="flex items-center gap-2.5 rounded-2xl bg-surface-2 border border-line/70 px-3 sm:px-3.5 py-2.5 text-sm min-w-0">
                      <Avatar id={u.avatar} size={28} />
                      <UserName user={u} className="font-semibold flex-1" />
                      {inviteButton(u.id)}
                    </li>
                  ))}
                </ul>
              ))}
          </section>
        )}

        {you.canManage && room.phase === "waiting" && (
          <section className="grid grid-cols-1 gap-2 border-t border-line pt-3">
            <p className="label">{t("room.inviteBots")}</p>
            <div className="flex gap-2">
              <select className="input" value={difficulty} onChange={(e) => setDifficulty(e.target.value as typeof difficulty)} aria-label={t("create.botDifficulty")}>
                {BOT_DIFFICULTIES.map((d) => (
                  <option key={d} value={d}>
                    {t(`difficulty.${d}`)}
                  </option>
                ))}
              </select>
              <button className="btn-secondary shrink-0" disabled={freeSeats === 0} onClick={() => send({ type: "room.addBot", difficulty })}>
                <Bot size={15} /> {t("room.addBot")}
              </button>
            </div>
            <p className="text-xs text-muted">{t("room.freeSeats", { n: freeSeats })}</p>
          </section>
        )}

        <section className="border-t border-line pt-3">
          <p className="label">{t("room.inviteLink")}</p>
          {link ? (
            <div className="flex gap-2">
              <input className="input font-mono text-xs" readOnly value={link} onFocus={(e) => e.currentTarget.select()} aria-label={t("room.inviteLink")} />
              <button
                className="btn-secondary shrink-0"
                onClick={() => {
                  void navigator.clipboard?.writeText(link);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 2000);
                }}
              >
                <Copy size={14} /> {copied ? t("common.copied") : t("common.copy")}
              </button>
            </div>
          ) : (
            <button
              className="btn-secondary w-full"
              onClick={() =>
                post<{ code: string }>("/api/invite-links", { roomId: room.id })
                  .then((r) => setLink(`${location.origin}${location.pathname}#/invite/${r.code}`))
                  .catch(setError)
              }
            >
              {t("room.createLink")}
            </button>
          )}
        </section>
        <ErrorText error={error} />
      </div>
    </Modal>
  );
}

/**
 * The Mafia room before the start. The players sit at the same table they will play at: open
 * chairs invite you to sit (or the host to add a bot), the host wears a crown, ready players carry
 * a check, offline players a dashed ring. Beside the table: the room's role setup at a glance (set,
 * balance, problems) with the full configurator one click away, and the start controls.
 *
 * Uses the room's own messages only (room.ready, room.seat, room.addBot, room.removeBot,
 * room.kick, room.mute, room.transferHost, room.updateSettings, room.start); the server checks
 * every one of them.
 */
import "./text";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Bot, Check, CheckCircle2, Crown, Link2, Play, ScrollText, UserMinus, UserPlus, Users, VolumeX, X } from "lucide-react";
import { summarizeSetup } from "@corpo/game-engine/games/mafia";
import { BOT_DIFFICULTIES, type RoomSnapshot } from "@corpo/shared/client";
import { useT } from "../../i18n";
import { FactionBar, Portal } from "./common";
import { MafiaTable } from "./MafiaTable";
import { activeSet, Balance, MafiaSetup, readMafiaConfig, setName, SetupIssues } from "./MafiaSetup";
import { Seat, type SeatData } from "./Seat";
import { SocialBar, TableSwitches, useSeatSocial } from "./social";
import "../mafia.css";

interface LobbyYou {
  userId: string;
  seat: number | null;
  spectator: boolean;
  isHost: boolean;
  canManage: boolean;
}

export function MafiaLobby({ room, you, send, onInvite }: { room: RoomSnapshot; you: LobbyYou; send(m: Record<string, unknown>): void; onInvite?: () => void }) {
  const t = useT();
  const [difficulty, setDifficulty] = useState(room.settings.botDifficulty);
  const [setupOpen, setSetupOpen] = useState(false);
  const [menu, setMenu] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);
  const mySeat = you.seat !== null ? room.seats[you.seat] : undefined;
  const occupied = room.seats.filter((s) => s.occupant !== "empty");
  const ready = occupied.filter((s) => s.occupant === "bot" || s.ready).length;
  const canMove = mySeat !== undefined && room.phase === "waiting";
  const config = useMemo(() => readMafiaConfig(room.settings.gameConfig), [room.settings.gameConfig]);
  const summary = summarizeSetup(config, occupied.length);
  const set = activeSet(config);
  const seatSocial = useSeatSocial();

  const copyLink = async () => {
    const url = `${window.location.origin}${window.location.pathname}#/room/${room.id}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      window.prompt(t("mafia.lobby.copyLink"), url);
    }
  };

  const seatData = (i: number): SeatData => {
    const s = room.seats[i]!;
    const isHost = Boolean(s.user && s.user.id === room.hostId);
    if (s.occupant === "empty") return { seat: i, name: t("room.emptySeat"), empty: true, sub: canMove ? t("teams.sitHere") : you.canManage ? t("room.addBot") : null };
    if (s.occupant === "bot") return { seat: i, name: `${t("common.bot")} ${s.botName ?? ""}`.trim(), bot: true, ready: true, sub: t(`difficulty.${s.botDifficulty ?? "medium"}`) };
    const social = seatSocial(s.user?.id, s.user?.username ?? "");
    return {
      media: social.media,
      live: social.live,
      micOff: social.micOff,
      hand: social.hand,
      reaction: social.reaction,
      says: social.says,
      seat: i,
      name: s.user?.username ?? `#${i + 1}`,
      avatar: s.user?.avatar,
      you: s.user?.id === you.userId,
      host: isHost,
      ready: s.ready,
      offline: !s.connected,
      sub: !s.connected ? t("room.disconnected") : s.ready ? t("room.ready") : t("room.notReady"),
    };
  };

  const onSeat = (i: number) => {
    const s = room.seats[i]!;
    if (s.occupant === "empty") {
      if (canMove) send({ type: "room.seat", seat: i });
      else if (you.canManage) send({ type: "room.addBot", difficulty });
      return;
    }
    if (you.canManage && !(s.user && s.user.id === you.userId)) setMenu((m) => (m === i ? null : i));
  };

  const waitingFor = occupied.length - ready;
  return (
    <div className="mf-root mf-lobby">
      <header className="mf-lobby-head">
        <div className="min-w-0">
          <p className="mf-kicker">
            {t("games.mafia.name")} · {t(`create.${room.visibility}`)}
          </p>
          <h2 className="mf-lobby-title">{room.name}</h2>
          <p className="mf-lobby-meta">
            <span className="mf-fact">
              <Users size={14} aria-hidden="true" />
              <b>{occupied.length}</b>
              <span className="mf-fact-of">/ {room.maxPlayers}</span>
            </span>
            <span>{t("mafia.lobby.readyCount", { ready, total: occupied.length })}</span>
          </p>
        </div>
        <div className="mf-lobby-actions">
          <button type="button" className="mf-btn-quiet" data-variant="outline" onClick={() => void copyLink()}>
            {copied ? <Check size={15} aria-hidden="true" /> : <Link2 size={15} aria-hidden="true" />} {copied ? t("common.copied") : t("mafia.lobby.copyLink")}
          </button>
          {onInvite && (
            <button type="button" className="mf-btn-quiet" data-variant="outline" onClick={onInvite}>
              <UserPlus size={15} aria-hidden="true" /> {t("room.invite")}
            </button>
          )}
        </div>
      </header>

      <div className="mf-lobby-body">
        <div className="mf-lobby-main">
        <MafiaTable
          count={room.maxPlayers}
          anchor={you.seat}
          label={t("room.seats")}
          renderSeat={(i, place) => {
            const d = seatData(i);
            const clickable = d.empty ? canMove || you.canManage : you.canManage && !d.you;
            return (
              <div className="mf-lobby-seat">
                <Seat
                  d={d}
                  size={place.size}
                  top={place.top}
                  label={[`${t("mafia.ui.seat", { n: i + 1 })}: ${d.name}`, d.sub, ...(d.says ?? [])].filter(Boolean).join(", ")}
                  onClick={clickable ? () => onSeat(i) : undefined}
                />
                {menu === i && <SeatMenu room={room} seat={i} you={you} send={send} onClose={() => setMenu(null)} />}
              </div>
            );
          }}
        >
          <div className="mf-stage-block" data-kind="lobby">
            <p className="mf-stage-kicker">{setName(t, set)}</p>
            <p className="mf-stage-title">{occupied.length < 4 ? t("mafia.lobby.needPlayers", { n: 4 - occupied.length }) : waitingFor > 0 ? t("mafia.lobby.waitingReady", { n: waitingFor }) : t("mafia.lobby.allReady")}</p>
            <div className="mf-lobby-fbar">
              <FactionBar counts={summary.byFaction} total={summary.selected} />
            </div>
            <p className="mf-stage-sub">{t("mafia.lobby.tableHint")}</p>
          </div>
        </MafiaTable>
        <SocialBar playing={false} />
        </div>

        <aside className="mf-lobby-side">
          <section className="mf-lobby-card" aria-labelledby="mf-lobby-setup">
            <header className="mf-lobby-card-head">
              <ScrollText size={16} aria-hidden="true" />
              <div className="min-w-0">
                <h3 id="mf-lobby-setup">{t("mafia.setup.title")}</h3>
                <p>{setName(t, set)}</p>
              </div>
            </header>
            <Balance summary={summary} />
            <SetupIssues summary={summary} compact />
            <button type="button" className="mf-btn-quiet" data-variant="outline" onClick={() => setSetupOpen(true)}>
              <ScrollText size={15} aria-hidden="true" /> {you.isHost && room.phase === "waiting" ? t("mafia.lobby.configure") : t("mafia.lobby.viewRoles")}
            </button>
          </section>

          <section className="mf-lobby-card mf-lobby-start" aria-label={t("room.start")}>
            {mySeat && (
              <button type="button" className="mf-ready" aria-pressed={mySeat.ready} onClick={() => send({ type: "room.ready", ready: !mySeat.ready })}>
                <CheckCircle2 size={18} aria-hidden="true" />
                <span>
                  <b>{mySeat.ready ? t("mafia.lobby.youReady") : t("mafia.lobby.markReady")}</b>
                  <small>{mySeat.ready ? t("mafia.lobby.tapUnready") : t("mafia.lobby.readyHint")}</small>
                </span>
              </button>
            )}
            {you.canManage && (
              <div className="mf-lobby-bots">
                <select className="mf-select" value={difficulty} onChange={(e) => setDifficulty(e.target.value as typeof difficulty)} aria-label={t("create.botDifficulty")}>
                  {BOT_DIFFICULTIES.map((d) => (
                    <option key={d} value={d}>
                      {t(`difficulty.${d}`)}
                    </option>
                  ))}
                </select>
                <button type="button" className="mf-btn-quiet" data-variant="outline" disabled={occupied.length >= room.maxPlayers} onClick={() => send({ type: "room.addBot", difficulty })}>
                  <Bot size={15} aria-hidden="true" /> {t("room.addBot")}
                </button>
              </div>
            )}
            {you.isHost ? (
              <>
                <button type="button" className="mf-btn-primary mf-start" onClick={() => send({ type: "room.start" })}>
                  <Play size={16} className="fill-current" aria-hidden="true" /> {t("mafia.lobby.start")}
                </button>
                {summary.errors.length > 0 && <p className="mf-lobby-note" data-tone="bad">{t("mafia.lobby.fixFirst")}</p>}
              </>
            ) : (
              <p className="mf-lobby-note">{you.spectator ? t("room.spectating") : t("room.waiting")}</p>
            )}
          </section>
          <TableSwitches />
        </aside>
      </div>

      {setupOpen && (
        <Portal>
          <SetupDialog title={t("mafia.setup.title")} onClose={() => setSetupOpen(false)}>
            <MafiaSetup
              gameConfig={room.settings.gameConfig}
              players={occupied.length}
              canEdit={you.isHost && room.phase === "waiting"}
              onChange={(gameConfig) => send({ type: "room.updateSettings", settings: { gameConfig } })}
            />
          </SetupDialog>
        </Portal>
      )}
    </div>
  );
}

/** The host's actions on an occupied seat. */
function SeatMenu({ room, seat, you, send, onClose }: { room: RoomSnapshot; seat: number; you: LobbyYou; send(m: Record<string, unknown>): void; onClose(): void }) {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  const s = room.seats[seat]!;
  useEffect(() => {
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.parentElement?.contains(e.target as Node)) onClose();
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    ref.current?.querySelector("button")?.focus();
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [onClose]);
  const run = (m: Record<string, unknown>) => {
    send(m);
    onClose();
  };
  return (
    <div ref={ref} className="mf-menu mf-seat-menu" role="menu">
      {s.occupant === "bot" ? (
        <button type="button" role="menuitem" onClick={() => run({ type: "room.removeBot", seat })}>
          <UserMinus size={14} aria-hidden="true" /> {t("room.removeBot")}
        </button>
      ) : s.user && !s.user.badges.admin ? (
        <>
          {you.isHost && (
            <button type="button" role="menuitem" onClick={() => run({ type: "room.transferHost", userId: s.user!.id })}>
              <Crown size={14} aria-hidden="true" /> {t("room.makeHost")}
            </button>
          )}
          <button type="button" role="menuitem" onClick={() => run({ type: "room.mute", userId: s.user!.id, muted: true })}>
            <VolumeX size={14} aria-hidden="true" /> {t("room.mute")}
          </button>
          <button type="button" role="menuitem" data-tone="danger" onClick={() => run({ type: "room.kick", userId: s.user!.id })}>
            <UserMinus size={14} aria-hidden="true" /> {t("room.kick")}
          </button>
        </>
      ) : (
        <p className="mf-menu-note">{t("mafia.lobby.noActions")}</p>
      )}
    </div>
  );
}

function SetupDialog({ title, onClose, children }: { title: string; onClose(): void; children: ReactNode }) {
  const t = useT();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);
  return (
    <div className="mf-sheet-scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="mf-sheet" role="dialog" aria-modal="true" aria-label={title}>
        <button type="button" className="mf-icon-btn mf-sheet-close" aria-label={t("common.close")} onClick={onClose}>
          <X size={16} />
        </button>
        {children}
        <div className="mf-sheet-foot">
          <button type="button" className="mf-btn-primary" onClick={onClose}>
            {t("mafia.lobby.done")}
          </button>
        </div>
      </div>
    </div>
  );
}

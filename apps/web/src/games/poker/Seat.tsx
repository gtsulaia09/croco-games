import type { CSSProperties } from "react";
import { Ban, Bot, Flame, Hourglass, Trophy, WifiOff } from "lucide-react";
import type { SeatInfo } from "@corpo/shared/client";
import { useT } from "../../i18n";
import { Avatar } from "../../components/ui";
import { PlayingCard } from "../cards";
import { ChipIcon } from "../common";
import { useTurnClock } from "./hooks";
import type { Box } from "./layout";
import type { SeenAction } from "./motion";

export const fmt = (n: number) => n.toLocaleString();

/** Inline position of a layout box: centre and size in percent of the felt. */
export function boxStyle(b: Box): CSSProperties {
  return { left: `${(b.x - b.w / 2).toFixed(3)}%`, top: `${(b.y - b.h / 2).toFixed(3)}%`, width: `${b.w.toFixed(3)}%`, height: `${b.h.toFixed(3)}%` };
}

export type SeatState = "acting" | "waiting" | "folded" | "allin" | "offline" | "bot" | "out" | "winner";

export interface SeatProps {
  seat: number;
  spot: Box;
  /** The large seat at the bottom of the table. */
  bottom: boolean;
  info: SeatInfo | undefined;
  name: string;
  chips: number;
  folded: boolean;
  allIn: boolean;
  busted: boolean;
  holeCount: number;
  /** The viewer's own cards (only ever for the viewer's seat). */
  own: string[] | null;
  /** Cards this seat showed down in the hand being shown as the result. */
  shown: string[] | null;
  /** Cards of the winning five (lit); others shown at the seat are dimmed. */
  lit: ReadonlySet<string> | null;
  /** Own cards used by the current best hand. */
  used: ReadonlySet<string>;
  /** Hand name shown down at this seat. */
  shownHand: string | null;
  mucked: boolean;
  won: number | null;
  blind: "sb" | "bb" | null;
  acting: boolean;
  deadline: number | null;
  action: SeenAction | undefined;
  pulse: boolean;
  /** Key that changes on every deal, so the deal animation replays once per hand. */
  dealKey: string;
  /** Deal order of this seat from the dealer's left, for the deal stagger. */
  dealOrder: number;
  players: number;
  motion: boolean;
  /** Unit offset (cqw) from this seat towards the table centre, for the deal and fold motion. */
  toCenter: { dx: number; dy: number };
}

/**
 * One seat: cards above a name plate. Every state is written out (an icon and a word), never shown
 * by colour alone.
 */
export function Seat(p: SeatProps) {
  const t = useT();
  const offline = Boolean(p.info && p.info.occupant === "human" && !p.info.connected);
  const bot = Boolean(p.info?.botControlled);
  const state: SeatState = p.busted
    ? "out"
    : p.won !== null
      ? "winner"
      : p.acting
        ? "acting"
        : p.folded
          ? "folded"
          : p.allIn
            ? "allin"
            : offline
              ? "offline"
              : bot
                ? "bot"
                : "waiting";

  const tag = (() => {
    if (state === "out") return { icon: <Ban size={12} aria-hidden="true" />, text: t("poker.busted") };
    if (state === "winner") return { icon: <Trophy size={12} aria-hidden="true" />, text: `+${fmt(p.won ?? 0)}` };
    if (state === "folded") return { icon: null, text: t("poker.fold") };
    if (state === "allin") return { icon: <Flame size={12} aria-hidden="true" />, text: t("poker.allin") };
    if (state === "acting") return { icon: <Hourglass size={12} aria-hidden="true" />, text: t("gx.poker.timeLeft") };
    if (p.action) return { icon: null, text: t(`gx.poker.did.${p.action.kind}`, { n: fmt(p.action.to) }) };
    return null;
  })();
  // One tag under the avatar, so two words never collide: at a showdown the shown hand (with the
  // amount won), otherwise the seat's state. Offline and bot are small icons beside it.
  const main = p.shownHand
    ? {
        tone: state === "winner" ? "winner" : "hand",
        icon: state === "winner" ? <Trophy size={12} aria-hidden="true" /> : null,
        text: state === "winner" ? `+${fmt(p.won ?? 0)} · ${p.shownHand}` : p.shownHand,
      }
    : p.mucked && state !== "winner"
      ? { tone: "folded", icon: null, text: t("poker.mucked") }
      : tag && { tone: state, icon: tag.icon, text: tag.text };

  const cards = (() => {
    if (p.own && p.own.length > 0) {
      return p.own.map((c, i) => (
        <PlayingCard
          key={`${p.dealKey}-${c}`}
          card={c}
          size="mini"
          animate={p.motion ? "deal" : false}
          highlight={p.lit?.has(c) ? "winner" : p.used.has(c) ? "used" : false}
          className={p.folded || (p.lit && !p.lit.has(c) && p.shown) ? "pc-dim" : ""}
          style={dealStyle(p, i)}
        />
      ));
    }
    if (p.shown) {
      return p.shown.map((c) => (
        <PlayingCard key={`shown-${c}`} card={c} size="mini" animate={p.motion ? "flip" : false} highlight={p.lit?.has(c) ? "winner" : false} className={p.lit && !p.lit.has(c) ? "pc-dim" : ""} />
      ));
    }
    if (!p.folded && !p.busted && p.holeCount > 0) {
      return Array.from({ length: p.holeCount }, (_, i) => <PlayingCard key={`${p.dealKey}-${i}`} back size="mini" animate={p.motion ? "deal" : false} style={dealStyle(p, i)} />);
    }
    return null;
  })();

  return (
    <div
      className="pk-seat"
      style={boxStyle(p.spot)}
      data-bottom={p.bottom || undefined}
      data-edge={!p.bottom && p.spot.x > 52 ? "right" : undefined}
      data-state={state}
      data-n={p.own?.length ?? p.shown?.length ?? p.holeCount}
      data-pulse={p.pulse || undefined}
      data-offline={offline || undefined}
    >
      <div className="pk-cards" role="group" aria-label={p.own ? t("game.yourHand") : undefined}>
        {cards}
        {p.folded && !p.shown && !p.own && p.motion && <FoldedBacks key={`fold-${p.dealKey}`} n={p.holeCount || 2} to={p.toCenter} />}
      </div>
      <div className="pk-plate" data-active={p.acting || undefined}>
        <span className="pk-avatar">
          {p.info?.occupant === "human" ? <Avatar id={p.info.user?.avatar} size={40} title={p.name} /> : <span className="pk-avatar-bot" aria-hidden="true"><Bot size={18} /></span>}
          {offline && (
            <span className="pk-avatar-flag" title={t("room.disconnected")}>
              <WifiOff size={11} aria-hidden="true" />
            </span>
          )}
          {p.acting && <SeatTimer deadline={p.deadline} />}
        </span>
        <span className="pk-id">
          <span className="pk-name" title={p.name}>
            {p.name}
          </span>
          <span className="pk-stack">
            <ChipIcon size={11} />
            <b>{fmt(p.chips)}</b>
            {p.blind && <span className="pk-blind">{t(p.blind === "sb" ? "ui.sb" : "ui.bb")}</span>}
          </span>
        </span>
        {(main || offline || bot) && (
          <span className="pk-tags">
            {main && (
              <span className="pk-tag" data-tone={main.tone}>
                {main.icon}
                {main.text}
              </span>
            )}
            {offline && state !== "out" && (
              <span className="pk-tag pk-tag-icon" data-tone="offline" title={t("room.disconnected")}>
                <WifiOff size={11} aria-hidden="true" />
                <span className="sr-only">{t("room.disconnected")}</span>
              </span>
            )}
            {bot && !offline && state !== "out" && (
              <span className="pk-tag pk-tag-icon" data-tone="bot" title={t("room.botControlled")}>
                <Bot size={11} aria-hidden="true" />
                <span className="sr-only">{t("room.botControlled")}</span>
              </span>
            )}
          </span>
        )}
      </div>
    </div>
  );
}

function dealStyle(p: SeatProps, card: number): CSSProperties {
  return { "--deal-i": card * p.players + p.dealOrder, "--deal-dx": `${p.toCenter.dx.toFixed(2)}cqw`, "--deal-dy": `${p.toCenter.dy.toFixed(2)}cqw` } as CSSProperties;
}

/** Folded cards slide towards the middle and fade, once. */
function FoldedBacks({ n, to }: { n: number; to: { dx: number; dy: number } }) {
  return (
    <span className="pk-fold" aria-hidden="true" style={{ "--fold-dx": `${(to.dx * 0.5).toFixed(2)}cqw`, "--fold-dy": `${(to.dy * 0.5).toFixed(2)}cqw` } as CSSProperties}>
      {Array.from({ length: n }, (_, i) => (
        <PlayingCard key={i} back size="mini" />
      ))}
    </span>
  );
}

/** The acting seat's clock: a ring around the avatar that drains, and the seconds left. */
function SeatTimer({ deadline }: { deadline: number | null }) {
  const t = useT();
  const clock = useTurnClock(deadline);
  if (!clock) return null;
  const secs = Math.ceil(clock.left / 1000);
  const low = secs <= 5 || clock.share < 0.25;
  return (
    <span className="pk-timer" data-low={low || undefined} role="timer" aria-label={`${t("gx.poker.timeLeft")}: ${secs}`}>
      <svg className="pk-timer-bar" viewBox="0 0 100 100" aria-hidden="true">
        <circle className="pk-timer-track" cx="50" cy="50" r="47" pathLength={1} />
        <circle className="pk-timer-left" cx="50" cy="50" r="47" pathLength={1} strokeDasharray={`${clock.share.toFixed(3)} 1`} />
      </svg>
      <span className="pk-timer-secs">{secs}</span>
    </span>
  );
}

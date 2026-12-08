/**
 * One seat at the Mafia table (and in the room before the start): the player's token with the seat
 * number, their name and one line under it (role, status). Every state has its own mark, so it
 * reads without colour too: speaking (brass ring and a lamp on the felt), your pick (a thick brass
 * ring and a corner tick), nominated (a crimson gavel tag), eliminated (greyed token struck
 * through, still named), offline (dashed ring), host (crown), ready (check).
 *
 * A seat that can be chosen is a button; everything else is plain text for screen readers.
 */
import type { CSSProperties, ReactNode } from "react";
import { Bot, Check, Crown, Gavel, Hand, MicOff, Plus, Skull, WifiOff } from "lucide-react";
import type { Faction, RoleId } from "@corpo/game-engine/games/mafia";
import { Avatar } from "../../components/ui";
import { RoleIcon } from "./common";

export interface SeatData {
  seat: number;
  name: string;
  avatar?: string;
  bot?: boolean;
  empty?: boolean;
  you?: boolean;
  host?: boolean;
  alive?: boolean;
  offline?: boolean;
  ready?: boolean;
  speaking?: boolean;
  nominated?: boolean;
  selected?: boolean;
  selectable?: boolean;
  /** Teammates who chose this player (Mafia's shared kill). */
  teamMarks?: number;
  votes?: number | null;
  role?: RoleId | null;
  faction?: Faction | null;
  /** Second line, when there is no role to show. */
  sub?: string | null;
  flags?: ReactNode;
  /** Live camera of this player (replaces the avatar inside the token). */
  media?: ReactNode;
  /** Voice activity layer inside the token (a ring that lights while they talk). */
  live?: ReactNode;
  /** In voice chat with the microphone off (a small struck mic). */
  micOff?: boolean;
  /** Hand raised to ask for the word. */
  hand?: boolean;
  /** A reaction they just sent (emoji bubble above the token). */
  reaction?: ReactNode;
  /** Extra words for the seat's accessible name (voice, camera, hand). */
  says?: string[];
}

export function Seat({ d, size, top, label, onClick, roleName, extra }: { d: SeatData; size: number; top?: boolean; label: string; onClick?: () => void; roleName?: string | null; extra?: ReactNode }) {
  const alive = d.alive !== false;
  const avatarSize = Math.round(size - 6);
  const body = (
    <>
      <span className="mf-seat-tok">
        {d.empty ? (
          <span className="mf-seat-empty">
            <Plus size={Math.round(size * 0.32)} aria-hidden="true" />
          </span>
        ) : d.bot ? (
          <span className="mf-seat-bot" style={{ width: avatarSize, height: avatarSize }}>
            <Bot size={Math.round(size * 0.42)} aria-hidden="true" />
          </span>
        ) : d.media ? (
          <span className="mf-seat-video" style={{ width: avatarSize, height: avatarSize }}>
            {d.media}
          </span>
        ) : (
          <Avatar id={d.avatar} size={avatarSize} title={d.name} />
        )}
        {d.live}
        {d.hand && alive && (
          <span className="mf-seat-hand" aria-hidden="true">
            <Hand size={12} />
          </span>
        )}
        {d.micOff && alive && !d.hand && (
          <span className="mf-seat-mic" aria-hidden="true">
            <MicOff size={10} />
          </span>
        )}
        {d.reaction ? (
          <span className="mf-seat-react" aria-hidden="true">
            {d.reaction}
          </span>
        ) : null}
        {!alive && <span className="mf-seat-slash" aria-hidden="true" />}
        <span className="mf-seat-num">{String(d.seat + 1).padStart(2, "0")}</span>
        {d.host && (
          <span className="mf-seat-host" aria-hidden="true">
            <Crown size={11} />
          </span>
        )}
        {!alive ? (
          <span className="mf-seat-badge" data-kind="dead" aria-hidden="true">
            <Skull size={11} />
          </span>
        ) : d.offline ? (
          <span className="mf-seat-badge" data-kind="offline" aria-hidden="true">
            <WifiOff size={11} />
          </span>
        ) : d.votes !== undefined && d.votes !== null && d.nominated ? (
          <span className="mf-seat-badge" data-kind="votes">
            {d.votes}
          </span>
        ) : d.ready ? (
          <span className="mf-seat-badge" data-kind="ready" aria-hidden="true">
            <Check size={11} strokeWidth={3} />
          </span>
        ) : null}
        {d.teamMarks ? (
          <span className="mf-seat-mark" aria-hidden="true">
            ×{d.teamMarks}
          </span>
        ) : null}
      </span>
      <span className="mf-seat-name">
        {d.name}
      </span>
      {d.nominated && alive ? (
        <span className="mf-seat-tag">
          <Gavel size={11} aria-hidden="true" /> {d.sub}
        </span>
      ) : d.role && roleName ? (
        <span className="mf-seat-role" data-faction={d.faction ?? undefined}>
          <RoleIcon role={d.role} size={11} /> {roleName}
        </span>
      ) : d.sub ? (
        <span className="mf-seat-sub">{d.sub}</span>
      ) : null}
      {d.flags ? <span className="mf-seat-flags">{d.flags}</span> : null}
      {extra}
    </>
  );
  const attrs = {
    className: "mf-seat",
    "data-alive": alive ? undefined : "false",
    "data-you": d.you ? "true" : undefined,
    "data-speaking": d.speaking ? "true" : undefined,
    "data-nominated": d.nominated ? "true" : undefined,
    "data-selected": d.selected ? "true" : undefined,
    "data-selectable": d.selectable ? "true" : undefined,
    "data-offline": d.offline ? "true" : undefined,
    "data-empty": d.empty ? "true" : undefined,
    "data-top": top ? "true" : undefined,
    "data-faction": d.faction ?? undefined,
    style: { "--tok": `${size}px` } as CSSProperties,
  };
  if (onClick) {
    return (
      <button type="button" {...attrs} aria-label={label} aria-pressed={d.selectable ? Boolean(d.selected) : undefined} onClick={onClick}>
        {body}
      </button>
    );
  }
  return (
    <div {...attrs} aria-label={label} role="group">
      {body}
    </div>
  );
}

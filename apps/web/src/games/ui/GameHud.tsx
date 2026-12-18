import type { ReactNode } from "react";
import type { SeatInfo } from "@corpo/shared/client";
import { useT } from "../../i18n";
import { SuitIcon, suitSymbol } from "../../components/ui";
import { isRedSuit, useSeatName } from "../common";
import { InGameBar } from "./GameBarSlot";
import { GameInfoButton } from "./GameInfo";

/**
 * The game's status in the page bar: whose turn it is and the board's own controls, on one line.
 * The game facts (score, deal, stake, trump, clock rules) are one tap away in the info window,
 * so the bar never wraps into a block of chips.
 */
export function GameHud({
  toAct,
  mySeat,
  seats,
  title,
  chips,
  flags,
  actions,
}: {
  toAct: number | null;
  mySeat: number | null;
  seats: SeatInfo[];
  title?: ReactNode;
  chips?: ReactNode;
  /** A rule that changes what the player may do right now (e.g. Crawford): stays visible in the bar. */
  flags?: ReactNode;
  actions?: ReactNode;
}) {
  const t = useT();
  const name = useSeatName(seats);
  const mine = toAct !== null && toAct === mySeat;
  const state = toAct === null ? "over" : mine ? "mine" : "wait";
  return (
    <InGameBar>
      <div className="phud">
        <span className="phud-turn" data-state={state} aria-live="polite">
          <i aria-hidden="true" />
          <span>{toAct === null ? t("game.finished") : mine ? t("game.yourTurn") : t("game.waitingFor", { name: name(toAct) })}</span>
        </span>
        {(actions || chips || title || flags) && (
          <div className="phud-actions">
            {flags && <span className="phud-flags">{flags}</span>}
            {actions}
            {(chips || title) && (
              <GameInfoButton>
                {title && <p className="phud-info-title">{title}</p>}
                {chips && <div className="phud-chips">{chips}</div>}
              </GameInfoButton>
            )}
          </div>
        )}
      </div>
    </InGameBar>
  );
}

export function HudFact({ label, value, tone, title, optional }: { label?: ReactNode; value: ReactNode; tone?: "gold" | "teal" | "warn" | "danger"; title?: string; optional?: boolean }) {
  return (
    <span className="phud-chip" data-tone={tone} title={title} data-optional={optional ? "true" : undefined}>
      {label && <span className="phud-chip-label">{label}</span>}
      <b>{value}</b>
    </span>
  );
}

/** Trump suit as a high-contrast HUD badge (or "no trump"). Shared across card games. */
export function TrumpFact({ suit, joker, pending }: { suit: string | null; joker?: boolean; pending?: boolean }) {
  const t = useT();
  return (
    <span className="phud-chip phud-trump" data-tone="gold" title={t("game.trump")}>
      <span className="phud-chip-label">{t("game.trump")}</span>
      {pending ? (
        // Not declared yet (nine-card deals): never show "no trump" before anyone said it.
        <b aria-label={t("joker.trumpPending")}>?</b>
      ) : suit ? (
        <span className="suit-chip suit-chip-trump" data-suit={suit} data-red={isRedSuit(suit) ? "true" : "false"}>
          <SuitIcon suit={suit} size={20} />
          <span className="sr-only">{suitSymbol(suit)}</span>
        </span>
      ) : (
        <b>{joker ? t("ui.jokerCard") : t("game.noTrump")}</b>
      )}
    </span>
  );
}

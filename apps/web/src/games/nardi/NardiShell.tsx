import { useSyncExternalStore, type ReactNode } from "react";
import type { SeatInfo } from "@corpo/shared/client";
import { useT } from "../../i18n";
import { GameHud, HudFact } from "../ui/GameHud";
import { GameNotification, type TableNotice } from "../ui/GameNotification";
import { PlayerSeat, SeatNumber } from "../ui/PlayerSeat";
import { VerticalBoard } from "./NardiSurface";
import "./nardi.css";

/** Phones held upright: the board stands on its side so it fills the tall screen. */
const PORTRAIT = "(orientation: portrait) and (max-width: 640px)";
function subscribe(cb: () => void) {
  const mq = window.matchMedia?.(PORTRAIT);
  mq?.addEventListener("change", cb);
  return () => mq?.removeEventListener("change", cb);
}
const usePortrait = () =>
  useSyncExternalStore(
    subscribe,
    () => Boolean(window.matchMedia?.(PORTRAIT).matches),
    () => false,
  );

/** A small checker in the colour of a side, shown on the seat plates. */
function Swatch({ mine }: { mine: boolean }) {
  return (
    <span
      className="nd-swatch"
      data-side={mine ? "me" : "opp"}
      aria-hidden="true"
    />
  );
}

/**
 * Page frame of every nardi variant: a slim status bar, the two players beside (or above and
 * below) the board, and the board itself as large as the screen allows.
 */
export function NardiShell({
  seats,
  mySeat,
  me,
  opp,
  active,
  deadline,
  pips,
  score,
  matchLength,
  chips,
  flags,
  notice,
  children,
}: {
  seats: SeatInfo[];
  mySeat: number | null;
  me: number;
  opp: number;
  /** Seat that has to act now (mover or cube responder); null when the match is over. */
  active: number | null;
  deadline: number | null;
  pips: readonly number[];
  score: readonly number[];
  matchLength: number;
  chips?: ReactNode;
  flags?: ReactNode;
  notice: TableNotice | null;
  children: ReactNode;
}) {
  const t = useT();
  const seat = (s: number, you: boolean) => (
    <PlayerSeat
      seat={s}
      seats={seats}
      active={active === s}
      deadline={deadline}
      you={you}
      className="nd-seat"
    >
      <Swatch mine={s === me} />
      <SeatNumber value={pips[s]} label={t("backgammon.pips")} />
    </PlayerSeat>
  );
  const vertical = usePortrait();
  return (
    <div
      className="pboard nd"
      data-game="backgammon"
      data-vertical={vertical ? "true" : "false"}
    >
      <div className="nd-main">
        <div className="nd-hud">
          <GameHud
            toAct={active}
            mySeat={mySeat}
            seats={seats}
            flags={flags}
            chips={
              <>
                <HudFact
                  tone="gold"
                  title={t("backgammon.matchTo", { n: matchLength })}
                  value={
                    <>
                      {score[me]} : {score[opp]}
                      <span
                        className="nd-target"
                        aria-label={t("backgammon.matchTo", { n: matchLength })}
                      >
                        /{matchLength}
                      </span>
                    </>
                  }
                />
                {chips}
              </>
            }
          />
        </div>
        <div className="nd-opp">{seat(opp, false)}</div>
        <div className="nd-board">
          <GameNotification notice={notice} />
          <VerticalBoard.Provider value={vertical}>
            {children}
          </VerticalBoard.Provider>
        </div>
        <div className="nd-me">{seat(me, mySeat !== null)}</div>
      </div>
    </div>
  );
}

import { useEffect, useState } from "react";
import { Hourglass, Timer } from "lucide-react";
import type { GameClockInfo, SeatInfo } from "@croco/shared/client";
import { useT } from "../i18n";
import { useSeatName } from "../games/common";

const fmt = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/** Ticks while a clock runs (paused in hidden tabs by the browser; values are recomputed from the server times). */
function useNow(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [active]);
  return now;
}

/**
 * Chess clock of games whose rules give every turn a fixed time plus a personal time bank (e.g.
 * 3-Card Bura 30 s + 60 s, Dominoes 30 s + 2 min). The server is the authority: these numbers
 * only display the server's times; when a turn's time runs out the bank drains.
 */
export function GameClockStrip({ clock, seats, mySeat }: { clock: GameClockInfo; seats: SeatInfo[]; mySeat: number | null }) {
  const t = useT();
  const name = useSeatName(seats);
  const now = useNow(clock.actor !== null);
  const turnLeft = clock.turnEndsAt !== null ? clock.turnEndsAt - now : null;
  const overtime = turnLeft !== null && turnLeft < 0 ? -turnLeft : 0;
  return (
    <div className="game-clock" role="timer" aria-label={t("clock.title")}>
      {clock.banks.map((bank, seat) => {
        const active = clock.actor === seat;
        const left = active ? Math.max(0, bank - overtime) : bank;
        const inBank = active && overtime > 0;
        const low = active && (inBank ? left <= 10_000 : (turnLeft ?? 0) <= 5_000);
        return (
          <div key={seat} className="game-clock-seat" data-active={active || undefined} data-low={low || undefined} data-me={seat === mySeat || undefined}>
            <span className="game-clock-name">{seat === mySeat ? t("common.you") : name(seat)}</span>
            {active && turnLeft !== null && (
              <span className="game-clock-turn tabular-nums" title={t("clock.turn")}>
                <Timer size={12} aria-hidden="true" /> {inBank ? "0:00" : fmt(turnLeft)}
              </span>
            )}
            <span className="game-clock-bank tabular-nums" data-draining={inBank || undefined} title={t("clock.bank")}>
              <Hourglass size={12} aria-hidden="true" /> {fmt(left)}
            </span>
          </div>
        );
      })}
    </div>
  );
}

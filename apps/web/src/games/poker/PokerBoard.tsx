import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import type { PokerView } from "@corpo/game-engine/games/poker";
import { useT } from "../../i18n";
import { sortHand } from "../cardOrder";
import { ChipStack, HudChip, TurnBar, useSeatName, type BoardProps } from "../common";
import { pokerCues } from "../sound/cues";
import { useGameSounds } from "../sound/useGameSounds";
import { BetPanel } from "./BetPanel";
import { Center } from "./Center";
import { motionAllowed, storedMotion, useTableEvents, useTableShape } from "./hooks";
import { cqwOffset, tableLayout } from "./layout";
import { bestHandPreview, winningCards } from "./pokerUi";
import { boxStyle, fmt, Seat } from "./Seat";
import "./poker.css";

/** Blind seats: from the engine (current hand); computed for views saved before the engine sent them. */
function blindSeats(view: PokerView): { sb: number | null; bb: number | null } {
  if (view.sb !== undefined && view.bb !== undefined) return { sb: view.sb, bb: view.bb };
  const active = view.players.filter((p) => !p.busted).map((p) => p.seat);
  if (active.length < 2) return { sb: null, bb: null };
  const start = Math.max(0, active.indexOf(view.dealer));
  if (active.length === 2) return { sb: active[start]!, bb: active[(start + 1) % 2]! };
  return { sb: active[(start + 1) % active.length]!, bb: active[(start + 2) % active.length]! };
}

const EMPTY: ReadonlySet<string> = new Set();

/**
 * Texas Hold'em and Omaha. The server is the only source of truth: this board draws the view it
 * gets, offers only the actions the view says are legal, and animates the difference between two
 * views without ever changing a number.
 */
export default function PokerBoard({ view, mySeat, seats, deadline, onAction }: BoardProps<PokerView>) {
  useGameSounds(view, mySeat, pokerCues);
  const t = useT();
  const name = useSeatName(seats);
  const rootRef = useRef<HTMLDivElement>(null);
  const shape = useTableShape(rootRef);
  const [motionPref] = useState(storedMotion);
  const motion = motionAllowed(motionPref);
  const ev = useTableEvents(view, motion);

  const n = view.players.length;
  const holeCards = view.holeCards ?? (view.variant === "omaha" ? 4 : 2);
  const layout = useMemo(() => tableLayout(n, shape, holeCards), [n, shape, holeCards]);
  const bottom = mySeat ?? 0;
  const kOf = (s: number) => (s - bottom + n) % n;
  const middle = { x: 50, y: layout.center.y };
  const result = ev.result;
  // While a finished hand is on the table, the table is that hand: its board, the cards shown and
  // your cards from it. The next hand is dealt when it goes (or when you move on).
  const showing = result !== null;
  const ownHole = showing && ev.lastHole ? ev.lastHole : (view.you?.hole ?? []);
  const dealHand = showing ? result.handNumber : view.handNumber;
  const lit = useMemo(() => (result ? winningCards(result) : (EMPTY as Set<string>)), [result]);
  const preview = bestHandPreview(view);
  const usedHole = useMemo(() => new Set(preview?.hole ?? []), [preview]);
  const usedBoard = useMemo(() => new Set(preview?.board ?? []), [preview]);
  const blinds = blindSeats(view);
  const won = new Map<number, number>();
  for (const a of result?.awards ?? []) won.set(a.seat, (won.get(a.seat) ?? 0) + a.amount);
  const you = view.you;
  const me = mySeat !== null ? view.players[mySeat] : undefined;
  const dealerSpot = layout.seats[kOf(view.dealer)]?.dealer;
  const hasPanel = mySeat !== null && !!me && !!you && !me.busted && view.phase !== "over";
  const panelRef = useRef<HTMLDivElement>(null);
  // The table takes the height the panel leaves: its measured height goes to --pk-panel-h.
  useLayoutEffect(() => {
    const root = rootRef.current;
    const el = panelRef.current;
    if (!root) return;
    if (!el || typeof ResizeObserver === "undefined") {
      root.style.removeProperty("--pk-panel-h");
      return;
    }
    const set = () => root.style.setProperty("--pk-panel-h", `${Math.ceil(el.getBoundingClientRect().height)}px`);
    set();
    const ro = new ResizeObserver(set);
    ro.observe(el);
    return () => ro.disconnect();
  }, [hasPanel]);

  return (
    <div ref={rootRef} className="board pk" data-shape={shape} data-motion={motion ? "full" : "reduced"} data-variant={view.variant}>
      <TurnBar
        toAct={view.toAct}
        mySeat={mySeat}
        deadline={deadline}
        seats={seats}
        extra={
          <>
            <HudChip>{t(`poker.structures.${view.structure}`)}</HudChip>
            <HudChip>
              {t("poker.blinds", { sb: fmt(view.blinds.small), bb: fmt(view.blinds.big) })}
              {view.blinds.ante > 0 ? ` · ${t("gx.poker.ante", { n: fmt(view.blinds.ante) })}` : ""}
            </HudChip>
            <HudChip>{t("poker.handOf", { n: view.handNumber, max: view.maxHands })}</HudChip>
          </>
        }
      />

      <div className="pk-main">
        <div className="pk-rail">
          <div className="pk-felt" style={{ "--pk-ar": layout.aspect } as CSSProperties}>
            <div className="pk-line" aria-hidden="true" />

            <Center view={view} box={layout.center} result={result} runout={ev.runout} lit={lit} used={usedBoard} name={name} mySeat={you ? mySeat : null} motion={motion} live={ev.live} />

            {view.players.map((p) => {
              const s = p.seat;
              const k = kOf(s);
              const spot = layout.seats[k];
              if (!spot) return null;
              const mine = s === mySeat && !!you;
              const shown = result && !mine ? (result.revealed[s] ?? null) : null;
              const hand = result?.hands?.[s];
              return (
                <Seat
                  key={s}
                  seat={s}
                  spot={spot.seat}
                  bottom={k === 0}
                  info={seats[s]}
                  name={name(s)}
                  chips={p.chips}
                  folded={p.folded}
                  allIn={p.allIn}
                  busted={p.busted}
                  holeCount={p.holeCount}
                  own={mine ? sortHand(ownHole) : null}
                  shown={shown}
                  lit={shown || (mine && result) ? lit : null}
                  used={mine && !showing ? usedHole : EMPTY}
                  shownHand={hand ? t(`poker.hands.${hand.category}`) : null}
                  mucked={Boolean(result?.mucked?.includes(s))}
                  won={won.get(s) ?? null}
                  blind={p.busted ? null : blinds.sb === s ? "sb" : blinds.bb === s ? "bb" : null}
                  acting={view.toAct === s}
                  deadline={view.toAct === s ? deadline : null}
                  action={ev.actions.get(s)}
                  pulse={ev.allInNow.has(s)}
                  dealKey={`h${dealHand}`}
                  dealOrder={(s - view.dealer - 1 + 2 * n) % n}
                  players={n}
                  motion={motion && ev.live}
                  toCenter={cqwOffset(layout, spot.seat, middle)}
                />
              );
            })}

            {view.players.map((p) => {
              if (p.street <= 0 || showing) return null;
              const spot = layout.seats[kOf(p.seat)];
              if (!spot) return null;
              const from = cqwOffset(layout, spot.bet, spot.seat);
              return (
                <div
                  key={`bet-${p.seat}-${view.handNumber}-${view.phase}-${p.street}`}
                  className="pk-bet"
                  data-motion={(motion && ev.live) || undefined}
                  style={{ ...boxStyle(spot.bet), "--from-dx": `${from.dx.toFixed(2)}cqw`, "--from-dy": `${from.dy.toFixed(2)}cqw` } as CSSProperties}
                >
                  <ChipStack amount={p.street} max={4} />
                  <span className="pk-bet-amount">{fmt(p.street)}</span>
                </div>
              );
            })}

            {dealerSpot && !view.players[view.dealer]?.busted && (
              <span className="pk-dealer" style={boxStyle(dealerSpot)} title={t("ui.dealer")} aria-label={t("ui.dealer")}>
                D
              </span>
            )}

            {ev.flights.map((f) => {
              const spot = layout.seats[kOf(f.seat)];
              if (!spot) return null;
              const at = f.kind === "collect" ? layout.pot : spot.seat;
              const from = f.kind === "collect" ? spot.bet : layout.pot;
              const d = cqwOffset(layout, at, from);
              return (
                <span
                  key={f.id}
                  className="pk-flight"
                  data-kind={f.kind}
                  aria-hidden="true"
                  style={{ left: `${at.x}%`, top: `${at.y}%`, "--dx": `${d.dx.toFixed(2)}cqw`, "--dy": `${d.dy.toFixed(2)}cqw`, "--delay": `${f.delay}ms` } as CSSProperties}
                >
                  <ChipStack amount={f.amount} max={f.kind === "award" ? 5 : 3} />
                  {f.kind === "award" && <b>+{fmt(f.amount)}</b>}
                </span>
              );
            })}
          </div>
        </div>

        {hasPanel && mySeat !== null && (
          <div className="pk-panel-wrap" ref={panelRef}>
            <BetPanel view={view} mySeat={mySeat} onAction={onAction} hold={showing ? ev.skipResult : null} />
          </div>
        )}
      </div>
    </div>
  );
}

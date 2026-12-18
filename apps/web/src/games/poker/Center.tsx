import type { CSSProperties } from "react";
import { Trophy, Undo2 } from "lucide-react";
import { evaluate5, type HandSummary, type PokerView } from "@corpo/game-engine/games/poker";
import { useT } from "../../i18n";
import { CardSlot, PlayingCard } from "../cards";
import { ChipStack } from "../common";
import type { Box } from "./layout";
import { handDetail, isSplit, winningFive } from "./pokerUi";
import { boxStyle, fmt } from "./Seat";

export interface CenterProps {
  view: PokerView;
  box: Box;
  /** The finished hand while it is held on the table. */
  result: HandSummary | null;
  /** Board cards of the result that were never seen live (an all-in run-out): they flip in. */
  runout: ReadonlySet<string>;
  /** Cards of the winning five. */
  lit: ReadonlySet<string>;
  /** Board cards your current best hand uses. */
  used: ReadonlySet<string>;
  name: (seat: number) => string;
  /** Your seat, so a hand you won is shown as yours. */
  mySeat: number | null;
  motion: boolean;
  /** False on the first view: cards already on the table do not replay their flip. */
  live: boolean;
}

/** Pot, side pots, the board and the finished hand's result, in the middle of the felt. */
export function Center({ view, box, result, runout, lit, used, name, mySeat, motion, live }: CenterProps) {
  const t = useT();
  const pots = view.pots ?? [];
  const streetBets = view.players.reduce((s, p) => s + p.street, 0);
  const board = result ? result.board : view.board;
  const omaha = view.variant === "omaha";
  const first = result?.awards[0] ?? null;
  const split = result ? isSplit(result) : false;
  const runoutOrder = result ? result.board.filter((c) => runout.has(c)) : [];
  // What you took from this hand, over every pot you won a share of.
  const yourAwards = result && mySeat !== null ? result.awards.filter((a) => a.seat === mySeat) : [];
  const youWon = yourAwards.reduce((s, a) => s + a.amount, 0);
  const yours = yourAwards[0] ?? null;
  const five = result && first ? winningFive(result, (yours ?? first).seat) : null;
  // Your own hand when you won, otherwise the first winner's, named with the ranks that decide it.
  const headSeat = yours?.seat ?? first?.seat ?? null;
  const headHand = result && headSeat !== null ? result.hands?.[headSeat] : undefined;
  const headCategory = yours?.category ?? (youWon > 0 ? undefined : first?.category);
  const headText = headHand ? handDetail(headHand, t) : headCategory ? t(`poker.hands.${headCategory}`) : null;
  // The best hand that lost at the showdown, so you can see what the winner beat.
  const beaten = result ? strongestLoser(result) : null;

  return (
    <div className="pk-center" style={boxStyle(box)} data-result={result ? "true" : undefined}>
      <div className="pk-center-top" aria-live="polite">
        {result && first ? (
          <span className="pk-result" data-you={youWon > 0 ? "won" : undefined} role="status">
            <Trophy className="pk-result-icon" aria-hidden="true" />
            <span className="pk-result-main">
              {youWon > 0 ? t("gx.poker.youWon", { amount: fmt(youWon) }) : t("poker.won", { name: name(first.seat), amount: fmt(first.amount) })}
            </span>
            {headText && <b className="pk-result-hand">{headText}</b>}
            {split && <span className="pk-pill" data-tone="gold">{t("gx.poker.splitPot")}</span>}
          </span>
        ) : (
          <>
            {view.pot > 0 && <ChipStack amount={view.pot} max={5} />}
            <span key={view.pot} className="pk-pot" data-pot-anchor="true">
              {t("poker.pot")} <b>{fmt(view.pot)}</b>
            </span>
            {(pots.length > 1 || (pots.length === 1 && streetBets > 0)) && (
              <span className="pk-pots" aria-label={t("gx.poker.pots")}>
                {pots.map((p, i) => (
                  <span key={i} className="pk-pill" title={p.eligible.map((s) => name(s)).join(", ")}>
                    {i === 0 ? t("gx.poker.mainPot") : t("gx.poker.sidePot", { n: i })} {fmt(p.amount)}
                  </span>
                ))}
              </span>
            )}
          </>
        )}
      </div>

      <div className="pk-board" role="group" aria-label={result ? t("gx.poker.lastHand") : t("ui.community")}>
        {board.map((c, i) => {
          const fresh = result ? runout.has(c) : live;
          const order = result ? runoutOrder.indexOf(c) : i < 3 ? i : 0;
          return (
            <PlayingCard
              key={`${result ? `r${result.handNumber}` : view.handNumber}-${c}`}
              card={c}
              size="mini"
              animate={motion && fresh ? "flip" : false}
              highlight={result ? (lit.has(c) ? "winner" : false) : used.has(c) ? "used" : false}
              className={result && lit.size > 0 && !lit.has(c) ? "pc-dim" : ""}
              style={{ "--deal-i": Math.max(0, order) } as CSSProperties}
            />
          );
        })}
        {Array.from({ length: Math.max(0, 5 - board.length) }, (_, i) => (
          <CardSlot key={`slot-${i}`} size="mini" />
        ))}
      </div>

      <div className="pk-center-foot">
        {result ? (
          <>
            {five && (
              <span className="pk-five" aria-label={`${t(`poker.hands.${five.category}`)}: ${[...five.hole, ...five.board].join(" ")}`}>
                <span className="pk-five-group">
                  <span className="pk-five-label">{t("gx.poker.fromHand")}</span>
                  {five.hole.map((c) => (
                    <PlayingCard key={c} card={c} size="mini" highlight="winner" />
                  ))}
                </span>
                <span className="pk-five-plus" aria-hidden="true">
                  +
                </span>
                <span className="pk-five-group">
                  <span className="pk-five-label">{t("gx.poker.fromBoard")}</span>
                  {five.board.map((c) => (
                    <PlayingCard key={c} card={c} size="mini" highlight="winner" />
                  ))}
                </span>
              </span>
            )}
            {beaten && <span className="pk-note pk-beaten">{t("gx.poker.beaten", { name: name(beaten.seat), hand: handDetail(beaten.hand, t) })}</span>}
            {five && <span className="pk-five-text">{`${t(`poker.hands.${five.category}`)} · ${five.hole.length} + ${five.board.length}`}</span>}
            {result.awards.filter((a, i) => (youWon > 0 ? a.seat !== mySeat : i > 0)).map((a, i) => (
              <span key={i} className="pk-note">
                {(result.pots?.length ?? 0) > 1 ? `${a.pot === 0 ? t("gx.poker.mainPot") : t("gx.poker.sidePot", { n: a.pot })}: ` : ""}
                {t("poker.won", { name: name(a.seat), amount: fmt(a.amount) })}
              </span>
            ))}
            {result.uncontested && <span className="pk-note">{t("gx.poker.uncontested")}</span>}
            {result.refunded.map((r) => (
              <span key={`r${r.seat}`} className="pk-note">
                <Undo2 size={11} aria-hidden="true" />
                {t("gx.poker.refunded", { name: name(r.seat), amount: fmt(r.amount) })}
              </span>
            ))}
          </>
        ) : (
          <span className="pk-street" title={t(omaha ? "gx.poker.omahaRule" : "gx.poker.holdemRule")}>
            {t(`poker.streets.${view.phase}`)}
          </span>
        )}
      </div>
    </div>
  );
}

type ShownHand = NonNullable<HandSummary["hands"]>[number];

/** The strongest hand shown at the showdown that won nothing. */
function strongestLoser(result: HandSummary): { seat: number; hand: ShownHand } | null {
  const winners = new Set(result.awards.map((a) => a.seat));
  let best: { seat: number; hand: ShownHand; value: number } | null = null;
  for (const [key, hand] of Object.entries(result.hands ?? {})) {
    const seat = Number(key);
    if (winners.has(seat) || hand.cards.length !== 5) continue;
    const value = evaluate5(hand.cards).value;
    if (!best || value > best.value) best = { seat, hand, value };
  }
  return best && { seat: best.seat, hand: best.hand };
}

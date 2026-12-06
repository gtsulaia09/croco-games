import { useEffect, useState, type CSSProperties } from "react";
import { Flame, Info, Trophy, Undo2 } from "lucide-react";
import type { PokerView } from "@croco/game-engine/games/poker";
import { useT } from "../i18n";
import { CardHand, CardSlot, PlayingCard } from "./cards";
import { sortHand } from "./cardOrder";
import { ChipIcon, ChipStack, GameTable, HudChip, opponentsOrder, SeatTag, TurnBar, useSeatName, type BoardProps } from "./common";

/** Blind seats: from the engine (current hand); computed for views saved before the engine sent them. */
function blindSeats(view: PokerView): { sb: number | null; bb: number | null } {
  if (view.sb !== undefined && view.bb !== undefined) return { sb: view.sb, bb: view.bb };
  const active = view.players.filter((p) => !p.busted).map((p) => p.seat);
  if (active.length < 2) return { sb: null, bb: null };
  const start = Math.max(0, active.indexOf(view.dealer));
  if (active.length === 2) return { sb: active[start]!, bb: active[(start + 1) % 2]! };
  return { sb: active[(start + 1) % active.length]!, bb: active[(start + 2) % active.length]! };
}

/** Seat angle (radians, 90° = bottom). Wide tables space seats evenly; tall (phone) tables keep
 * opponents on the upper arc so they never cover the community cards. */
function angleFor(k: number, n: number, tall: boolean): number {
  if (!tall || k === 0 || n <= 2) return Math.PI / 2 + (k * 2 * Math.PI) / n;
  const from = (145 * Math.PI) / 180;
  const span = (250 * Math.PI) / 180;
  return from + ((k - 1) * span) / Math.max(1, n - 2);
}

/** Where a point at angle `a` sits, as % of the table box. */
function place(a: number, r: { x: number; y: number }) {
  return { x: 50 + Math.cos(a) * r.x, y: 50 + Math.sin(a) * r.y, cos: Math.cos(a), sin: Math.sin(a) };
}

const pct = (v: number) => `${v.toFixed(2)}%`;
const fmt = (n: number) => n.toLocaleString();

export default function PokerBoard({ view, mySeat, seats, deadline, onAction }: BoardProps<PokerView>) {
  const t = useT();
  const name = useSeatName(seats);
  const you = view.you;
  const myTurn = view.toAct !== null && view.toAct === mySeat;
  const [amount, setAmount] = useState(you?.raise?.min ?? 0);

  useEffect(() => {
    if (you?.raise) setAmount(you.raise.min);
  }, [you?.raise?.min, you?.raise]);

  const me = mySeat !== null ? view.players[mySeat] : undefined;
  const range = you?.raise ?? null;
  const clamp = (v: number) => (range ? Math.max(range.min, Math.min(range.max, Math.round(v))) : v);
  const last = view.lastHand;
  const blinds = blindSeats(view);
  const winnerSeats = new Set((last?.awards ?? []).map((a) => a.seat));
  const isOmaha = view.variant === "omaha";
  const n = view.players.length;
  const bottom = mySeat ?? 0;
  const order = [bottom, ...opponentsOrder(n, bottom).filter((s) => s !== bottom)];
  const pots = view.pots ?? [];
  const streetBets = view.players.reduce((s, p) => s + p.street, 0);
  // Pot-sized presets: the pot as it stands after calling.
  const potAfterCall = view.pot + (you?.toCall ?? 0);
  const presetTo = (f: number) => clamp(view.currentBet + potAfterCall * f);
  const opening = view.currentBet === 0;
  const pending = myTurn && range ? clamp(amount) : null;

  return (
    <div className="board">
      <TurnBar
        toAct={view.toAct}
        mySeat={mySeat}
        deadline={deadline}
        seats={seats}
        extra={
          <>
            <HudChip tone="brand">{t(`games.${view.variant}.name`)}</HudChip>
            <HudChip>{t("poker.handOf", { n: view.handNumber, max: view.maxHands })}</HudChip>
            <HudChip>
              {t("poker.blinds", { sb: view.blinds.small, bb: view.blinds.big })}
              {view.blinds.ante > 0 ? ` · ${t("gx.poker.ante", { n: view.blinds.ante })}` : ""}
            </HudChip>
            <HudChip>{t(`poker.structures.${view.structure}`)}</HudChip>
          </>
        }
      />

      <div className="poker-rule flex flex-wrap items-center justify-center gap-2 text-[12px] text-[#a3acb7] text-center" title={t(isOmaha ? "gx.poker.omahaRule" : "gx.poker.holdemRule")}>
        <Info size={13} className="text-[#f2b544] shrink-0" />
        <span>{t(isOmaha ? "gx.poker.omahaRule" : "gx.poker.holdemRule")}</span>
      </div>

      <GameTable rail="leather" felt={view.variant} className="poker-table">
        <div className="felt-line" aria-hidden="true" />

        {/* Pots, community cards and showdown in the middle */}
        <div className="p-center">
          <div className="flex flex-wrap items-center justify-center gap-2">
            {view.pot > 0 && <ChipStack amount={view.pot} max={5} />}
            <span key={view.pot} className="amount-tag anim-pop" data-tone="pot">
              {t("poker.pot")}: {fmt(view.pot)}
            </span>
          </div>
          {(pots.length > 1 || (pots.length === 1 && streetBets > 0)) && (
            <div className="flex flex-wrap items-center justify-center gap-1.5" aria-label={t("gx.poker.pots")}>
              {pots.map((p, i) => (
                <span key={i} className="amount-tag" title={p.eligible.map((s) => name(s)).join(", ")}>
                  {i === 0 ? t("gx.poker.mainPot") : t("gx.poker.sidePot", { n: i })}: {fmt(p.amount)}
                </span>
              ))}
            </div>
          )}
          <span className="felt-label">
            {t(`poker.streets.${view.phase}`)}
            {isOmaha ? ` · ${t("poker.useHole")} + ${t("poker.useBoard")}` : ""}
          </span>
          <div className="p-board" aria-label={t("ui.community")} role="group">
            {view.board.map((c, i) => (
              <PlayingCard key={c} card={c} size="sm" animate="flip" style={{ "--deal-i": i < 3 ? i : 0 } as CSSProperties} />
            ))}
            {Array.from({ length: 5 - view.board.length }, (_, i) => (
              <CardSlot key={i} size="sm" />
            ))}
          </div>
          {last && last.awards.length > 0 && (
            <div className="showdown fade-in" aria-live="polite">
              {last.awards.map((a, i) => (
                <span key={i} className="win-tag">
                  <Trophy size={13} />
                  {(last.pots?.length ?? 0) > 1 && <span>{a.pot === 0 ? t("gx.poker.mainPot") : t("gx.poker.sidePot", { n: a.pot })} ·</span>}
                  <span>{t("poker.won", { name: name(a.seat), amount: fmt(a.amount) })}</span>
                  {a.category && <span className="font-semibold">· {t(`poker.hands.${a.category}`)}</span>}
                </span>
              ))}
              {last.uncontested && <span className="action-hint">{t("gx.poker.uncontested")}</span>}
              {last.refunded.map((r) => (
                <span key={`r${r.seat}`} className="action-hint inline-flex items-center gap-1">
                  <Undo2 size={12} />
                  {t("gx.poker.refunded", { name: name(r.seat), amount: fmt(r.amount) })}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Seats around the rail, bets in front of them, the dealer button */}
        {order.map((s, k) => {
          const p = view.players[s]!;
          const aw = angleFor(k, n, false);
          const at = angleFor(k, n, true);
          const dOff = (0.32 * 2 * Math.PI) / n;
          const wide = place(aw, { x: 45, y: 41 });
          const tall = place(at, { x: 38, y: 42 });
          const bet = place(aw, { x: 28, y: 26 });
          const betTall = place(at, { x: 22, y: 26 });
          const dl = place(aw + dOff, { x: 33, y: 31 });
          const dlTall = place(at + 0.35, { x: 27, y: 33 });
          const shown = last?.revealed[s];
          const shownHand = last?.hands?.[s];
          const isMe = s === mySeat;
          const posStyle = (a: { x: number; y: number }, b: { x: number; y: number }) =>
            ({ "--xw": pct(a.x), "--yw": pct(a.y), "--xt": pct(b.x), "--yt": pct(b.y) }) as CSSProperties;
          return (
            <div key={s} className="contents">
              <div className="p-seat" style={posStyle(wide, tall)}>
                {shown && view.board.length === 0 ? (
                  <div className="p-holes" title={shownHand ? t(`poker.hands.${shownHand.category}`) : undefined}>
                    {shown.map((c) => (
                      <PlayingCard key={c} card={c} size="xs" animate="flip" highlight={shownHand?.cards.includes(c) ? "winner" : false} />
                    ))}
                  </div>
                ) : !isMe && !p.folded && !p.busted && p.holeCount > 0 ? (
                  <div className="p-holes" data-back="true" style={{ "--cw": isOmaha ? "34px" : "40px" } as CSSProperties}>
                    {Array.from({ length: p.holeCount }, (_, i) => (
                      <PlayingCard key={i} back size="xs" />
                    ))}
                  </div>
                ) : null}
                <SeatTag seat={s} seats={seats} active={view.toAct === s} dimmed={p.folded || p.busted} compact className="p-plate">
                  <span className="seat-stat">
                    <ChipIcon size={12} />
                    <b>{fmt(p.chips)}</b>
                  </span>
                  {blinds.sb === s && !p.busted && <span className="seat-flag" data-tone="info">{t("ui.sb")}</span>}
                  {blinds.bb === s && !p.busted && <span className="seat-flag" data-tone="warn">{t("ui.bb")}</span>}
                  {p.folded && !p.busted && <span className="seat-flag">{t("poker.fold")}</span>}
                  {p.allIn && <span className="seat-flag" data-tone="danger">{t("poker.allin")}</span>}
                  {p.busted && <span className="seat-flag">{t("poker.busted")}</span>}
                  {shownHand && view.board.length === 0 && <span className="seat-flag">{t(`poker.hands.${shownHand.category}`)}</span>}
                  {last?.mucked?.includes(s) && view.board.length === 0 && <span className="seat-flag">{t("poker.mucked")}</span>}
                  {winnerSeats.has(s) && view.board.length === 0 && <Trophy size={13} className="text-[#f2b544]" />}
                </SeatTag>
              </div>

              {p.street > 0 && (
                <div
                  key={`${s}-${view.handNumber}-${view.phase}`}
                  className="p-bet anim-in"
                  style={{ ...posStyle(bet, betTall), "--from-x": `${(wide.cos * 40).toFixed(0)}px`, "--from-y": `${(wide.sin * 40).toFixed(0)}px` } as CSSProperties}
                >
                  <ChipStack amount={p.street} max={4} />
                  <span className="amount-tag">{fmt(p.street)}</span>
                </div>
              )}

              {view.dealer === s && (
                <div className="p-dealer" style={posStyle(dl, dlTall)}>
                  <span className="dealer-btn" title={t("ui.dealer")}>
                    D
                  </span>
                </div>
              )}
            </div>
          );
        })}
      </GameTable>

      {me && you && (
        <div className="poker-dock">
          <div className="grid justify-items-center gap-1">
            <CardHand label={t("game.yourHand")} size={isOmaha ? "md" : "lg"} spread="loose" dealKey={view.handNumber} cards={sortHand(you.hole).map((c) => ({ card: c }))} />
            {isOmaha && <span className="felt-label !text-[#8fd3ff]">{t("gx.poker.omahaHint")}</span>}
          </div>

          {myTurn && (
            <div className="action-bar fade-in">
              <span className="action-hint w-full text-center tabular-nums">
                {you.toCall > 0 ? t("poker.toCall", { n: fmt(you.toCall) }) : t("gx.poker.noBetToCall")}
                {range ? ` · ${t("gx.poker.betRange", { min: fmt(range.min), max: fmt(range.max) })}` : ""}
              </span>
              <button className="btn-danger btn-lg min-w-24" onClick={() => onAction({ type: "fold" })}>
                {t("poker.fold")}
              </button>
              {you.canCheck ? (
                <button className="btn-secondary btn-lg min-w-28" onClick={() => onAction({ type: "check" })}>
                  {t("poker.check")}
                </button>
              ) : (
                <button className="btn-secondary btn-lg min-w-28 tabular-nums" onClick={() => onAction({ type: "call" })}>
                  {t("poker.call", { n: fmt(you.toCall) })}
                </button>
              )}
              <button
                className="btn-primary btn-lg min-w-32 tabular-nums"
                disabled={pending === null}
                title={pending === null ? t("gx.poker.cannotRaise") : undefined}
                onClick={() => pending !== null && onAction({ type: "raise", to: pending })}
              >
                {opening ? t("poker.bet") : t("poker.raise")} {pending !== null ? fmt(pending) : ""}
              </button>
              <button
                className="btn-gold btn-lg min-w-24 tabular-nums"
                disabled={you.allInTo === null}
                title={you.allInTo === null ? t("gx.poker.cannotAllIn") : undefined}
                onClick={() => you.allInTo !== null && onAction({ type: "allin" })}
              >
                <Flame size={15} /> {t("poker.allin")}
                {you.allInTo !== null ? ` ${fmt(me.chips)}` : ""}
              </button>

              {range && range.max > range.min && (
                <div className="bet-row">
                  <div className="bet-presets">
                    <button type="button" className="hud-chip" onClick={() => setAmount(range.min)}>
                      {t("ui.minBet")}
                    </button>
                    <button type="button" className="hud-chip" onClick={() => setAmount(presetTo(0.5))}>
                      {t("ui.halfPot")}
                    </button>
                    <button type="button" className="hud-chip" onClick={() => setAmount(presetTo(0.75))}>
                      {t("ui.threeQuarterPot")}
                    </button>
                    <button type="button" className="hud-chip" onClick={() => setAmount(presetTo(1))}>
                      {t("ui.fullPot")}
                    </button>
                    <button type="button" className="hud-chip" onClick={() => setAmount(range.max)}>
                      {t("ui.maxBet")}
                    </button>
                  </div>
                  <div className="bet-amount">
                    <input
                      type="range"
                      min={range.min}
                      max={range.max}
                      value={clamp(amount)}
                      onChange={(e) => setAmount(Number(e.target.value))}
                      className="bet-range"
                      aria-label={opening ? t("poker.bet") : t("poker.raise")}
                    />
                    <input
                      type="number"
                      inputMode="numeric"
                      className="input bet-input font-extrabold tabular-nums text-center !rounded-full"
                      value={amount}
                      min={range.min}
                      max={range.max}
                      onChange={(e) => setAmount(Number(e.target.value))}
                      onBlur={() => setAmount(clamp(amount))}
                      aria-label={opening ? t("poker.bet") : t("poker.raise")}
                    />
                  </div>
                </div>
              )}
            </div>
          )}
          {!myTurn && view.currentBet > 0 && (
            <div className="flex justify-center">
              <span className="amount-tag">{t("poker.currentBet", { n: fmt(view.currentBet) })}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

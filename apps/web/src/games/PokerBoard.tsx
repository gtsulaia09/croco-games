import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Trophy, Undo2 } from "lucide-react";
import type { HandSummary, PokerView } from "@corpo/game-engine/games/poker";
import { useT } from "../i18n";
import { saveDeck, storedDeck, type DeckColours } from "../lib/deck";
import { CardSlot, PlayingCard } from "./cards";
import { betPresets, bestHandPreview, resolvePreAction, wagerAction, winningCards, type PreAction, type PresetId } from "./pokerUi";
import { sortHand } from "./cardOrder";
import { ChipIcon, ChipStack, GameTable, HudChip, opponentsOrder, SeatTag, TurnBar, useSeatName, type BoardProps } from "./common";
import { pokerCues } from "./sound/cues";
import { useGameSounds } from "./sound/useGameSounds";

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
  useGameSounds(view, mySeat, pokerCues);
  const t = useT();
  const name = useSeatName(seats);
  const you = view.you;
  const myTurn = view.toAct !== null && view.toAct === mySeat;
  const [amount, setAmount] = useState(you?.raise?.min ?? 0);
  const [pre, setPre] = useState<PreAction | null>(null);
  const [history, setHistory] = useState<HandSummary[]>([]);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [deck, setDeck] = useState<DeckColours>(storedDeck);
  const sentRef = useRef<string | null>(null);

  useEffect(() => {
    if (you?.raise) setAmount(you.raise.min);
  }, [you?.raise?.min, you?.raise]);

  // A pre-selected action lasts one street.
  useEffect(() => setPre(null), [view.handNumber, view.phase]);

  // A bet before your turn cancels a pre-selected Check, and a raise cancels a pre-selected Call.
  useEffect(() => {
    if (myTurn || !pre || !you) return;
    if ((pre.kind === "check" && you.toCall > 0) || (pre.kind === "call" && you.toCall !== pre.amount)) setPre(null);
  }, [myTurn, pre, you]);

  // Your turn: send the pre-selected action once, or drop it if it no longer fits.
  useEffect(() => {
    if (!myTurn || !pre) return;
    const key = `${view.handNumber}-${view.phase}-${view.currentBet}`;
    setPre(null);
    if (sentRef.current === key) return;
    const action = resolvePreAction(pre, view);
    if (action) {
      sentRef.current = key;
      onAction(action);
    }
  }, [myTurn, pre, view, onAction]);

  const last = view.lastHand;
  useEffect(() => {
    if (!last) return;
    setHistory((h) => (h.some((x) => x.handNumber === last.handNumber) ? h : [last, ...h].slice(0, 20)));
  }, [last]);

  const me = mySeat !== null ? view.players[mySeat] : undefined;
  const range = you?.raise ?? null;
  const clamp = (v: number) => (range ? Math.max(range.min, Math.min(range.max, Math.round(v))) : v);
  const blinds = blindSeats(view);
  const winnerSeats = new Set((last?.awards ?? []).map((a) => a.seat));
  const winCards = winningCards(last);
  const isOmaha = view.variant === "omaha";
  const n = view.players.length;
  const bottom = mySeat ?? 0;
  const order = [bottom, ...opponentsOrder(n, bottom).filter((s) => s !== bottom)];
  const pots = view.pots ?? [];
  const streetBets = view.players.reduce((s, p) => s + p.street, 0);
  const opening = view.currentBet === 0;
  const pending = myTurn && range ? clamp(amount) : null;
  const presets = myTurn ? betPresets(view) : [];
  const allInPreset = presets.some((p) => p.id === "allin");
  const pendingIsAllIn = pending !== null && you?.allInTo === pending;
  const preview = bestHandPreview(view);
  const usedBoard = new Set(preview?.board ?? []);
  const usedHole = new Set(preview?.hole ?? []);
  // Between hands the board is empty: show the last showdown's board with the winning cards lit.
  const showLast = view.board.length === 0 && !!last?.hands && Object.keys(last.hands).length > 0 && last.board.length > 0;
  const canPreAct = !myTurn && view.toAct !== null && view.phase !== "over" && !!me && !!you && you.hole.length > 0 && !me.folded && !me.busted && !me.allIn;
  const presetLabel = (id: PresetId) =>
    id === "min" ? t("ui.minBet") : id === "third" ? t("gx.poker.thirdPot") : id === "half" ? t("ui.halfPot") : id === "pot" ? t("ui.fullPot") : t("poker.allin");
  const togglePre = (p: PreAction) => setPre((cur) => (cur && cur.kind === p.kind ? null : p));
  const chooseDeck = (d: DeckColours) => {
    setDeck(d);
    saveDeck(d);
  };

  return (
    <div className="board">
      <TurnBar
        toAct={view.toAct}
        mySeat={mySeat}
        deadline={deadline}
        seats={seats}
        extra={
          <>
            <HudChip>{t("poker.handOf", { n: view.handNumber, max: view.maxHands })}</HudChip>
            <HudChip>
              {t("poker.blinds", { sb: view.blinds.small, bb: view.blinds.big })}
              {view.blinds.ante > 0 ? ` · ${t("gx.poker.ante", { n: view.blinds.ante })}` : ""}
            </HudChip>
          </>
        }
      />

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
          <span className="felt-label" title={t(isOmaha ? "gx.poker.omahaRule" : "gx.poker.holdemRule")}>
            {showLast ? t("gx.poker.lastHand") : t(`poker.streets.${view.phase}`)}
          </span>
          <div className="p-board" aria-label={showLast ? t("gx.poker.lastHand") : t("ui.community")} role="group">
            {showLast
              ? last!.board.map((c) => (
                  <PlayingCard key={c} card={c} size="sm" highlight={winCards.has(c) ? "winner" : false} className={winCards.has(c) ? "" : "pc-dim"} />
                ))
              : view.board.map((c, i) => (
                  <PlayingCard
                    key={c}
                    card={c}
                    size="sm"
                    animate="flip"
                    highlight={usedBoard.has(c) ? "used" : false}
                    style={{ "--deal-i": i < 3 ? i : 0 } as CSSProperties}
                  />
                ))}
            {Array.from({ length: 5 - (showLast ? last!.board.length : view.board.length) }, (_, i) => (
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
          const isMe = s === mySeat && !!you;
          // Your own seat sits on the bottom rail with your cards above it, so your bet and the
          // dealer button move to the sides to keep the cards clear.
          const bet = isMe ? { x: 66, y: 80 } : place(aw, { x: 28, y: 26 });
          const betTall = isMe ? { x: 80, y: 72 } : place(at, { x: 22, y: 26 });
          const dl = isMe && view.dealer === s ? { x: 36, y: 84 } : place(aw + dOff, { x: 33, y: 31 });
          const dlTall = isMe && view.dealer === s ? { x: 20, y: 80 } : place(at + 0.35, { x: 27, y: 33 });
          const shown = last?.revealed[s];
          const shownHand = last?.hands?.[s];
          const posStyle = (a: { x: number; y: number }, b: { x: number; y: number }) =>
            ({ "--xw": pct(a.x), "--yw": pct(a.y), "--xt": pct(b.x), "--yt": pct(b.y) }) as CSSProperties;
          return (
            <div key={s} className="contents">
              <div className="p-seat" data-me={isMe || undefined} style={posStyle(wide, tall)}>
                {isMe && you && you.hole.length > 0 ? (
                  <div key={view.handNumber} className="p-hero-cards" data-n={you.hole.length} role="group" aria-label={t("game.yourHand")}>
                    {sortHand(you.hole).map((c, i) => (
                      <PlayingCard
                        key={c}
                        card={c}
                        size="md"
                        animate="deal"
                        highlight={usedHole.has(c) ? "used" : false}
                        className={p.folded ? "pc-dim" : ""}
                        style={{ "--deal-i": i } as CSSProperties}
                      />
                    ))}
                  </div>
                ) : shown && view.board.length === 0 ? (
                  <div className="p-holes" title={shownHand ? t(`poker.hands.${shownHand.category}`) : undefined}>
                    {shown.map((c) => (
                      <PlayingCard
                        key={c}
                        card={c}
                        size="xs"
                        animate="flip"
                        highlight={winCards.has(c) && winnerSeats.has(s) ? "winner" : false}
                        className={shownHand?.cards.includes(c) ? "" : "pc-dim"}
                      />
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
                    <b className="tabular-nums">{fmt(p.chips)}</b>
                  </span>
                  {view.dealer === s && !p.busted && (
                    <span className="seat-flag" title={t("ui.dealer")}>
                      {t("gx.poker.btn")}
                    </span>
                  )}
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
          <div className="grid justify-items-center gap-1.5">
            {preview ? (
              <div className="p-best" aria-live="polite">
                <span className="p-best-label">
                  {t("gx.poker.bestHand")}: <b>{t(`poker.hands.${preview.category}`)}</b>
                </span>
                <span className="p-best-cards" aria-label={preview.cards.join(" ")}>
                  {preview.cards.map((c, i) => (
                    <PlayingCard key={c} card={c} size="xs" highlight={i < preview.hole.length ? "used" : false} />
                  ))}
                </span>
              </div>
            ) : (
              isOmaha && <span className="action-hint">{t("gx.poker.omahaHint")}</span>
            )}
          </div>

          {myTurn && (
            <div className="action-bar fade-in" role="group" aria-label={t("gx.poker.yourMove")}>
              <span className="action-hint w-full text-center tabular-nums">
                {you.toCall > 0 ? t("poker.toCall", { n: fmt(you.toCall) }) : t("gx.poker.noBetToCall")}
                {range ? ` · ${t("gx.poker.betRange", { min: fmt(range.min), max: fmt(range.max) })}` : ""}
              </span>

              {range && range.max > range.min && (
                <div className="bet-row">
                  <div className="bet-presets" role="group" aria-label={t("gx.poker.sizing")}>
                    {presets.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        className="hud-chip tabular-nums"
                        aria-pressed={pending === p.to}
                        title={fmt(p.to)}
                        onClick={() => setAmount(p.to)}
                      >
                        {presetLabel(p.id)}
                      </button>
                    ))}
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
                      className="input bet-input tabular-nums text-center"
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

              <div className="action-row">
                <button className="btn-secondary btn-lg act-fold" onClick={() => onAction({ type: "fold" })}>
                  {t("poker.fold")}
                </button>
                {you.canCheck ? (
                  <button className="btn-secondary btn-lg" onClick={() => onAction({ type: "check" })}>
                    {t("poker.check")}
                  </button>
                ) : (
                  <button className="btn-secondary btn-lg tabular-nums" onClick={() => onAction({ type: "call" })}>
                    {t("poker.call", { n: fmt(you.toCall) })}
                  </button>
                )}
                {pending !== null && (
                  <button className="btn-primary btn-lg tabular-nums" onClick={() => onAction(wagerAction(view, pending))}>
                    {pendingIsAllIn
                      ? t("gx.poker.allInFor", { n: fmt(pending) })
                      : opening
                        ? t("gx.poker.betTo", { n: fmt(pending) })
                        : t("gx.poker.raiseTo", { n: fmt(pending) })}
                  </button>
                )}
                {you.allInTo !== null && !allInPreset && (
                  <button className="btn-secondary btn-lg tabular-nums" onClick={() => onAction({ type: "allin" })}>
                    {t("gx.poker.allInFor", { n: fmt(you.allInTo) })}
                  </button>
                )}
              </div>
            </div>
          )}

          {canPreAct && (
            <div className="pre-actions" role="group" aria-label={t("gx.poker.preActions")}>
              <button type="button" className="hud-chip" aria-pressed={pre?.kind === "checkFold"} onClick={() => togglePre({ kind: "checkFold" })}>
                {t("gx.poker.checkFold")}
              </button>
              {you.toCall === 0 ? (
                <button type="button" className="hud-chip" aria-pressed={pre?.kind === "check"} onClick={() => togglePre({ kind: "check" })}>
                  {t("poker.check")}
                </button>
              ) : (
                <button
                  type="button"
                  className="hud-chip tabular-nums"
                  aria-pressed={pre?.kind === "call"}
                  onClick={() => togglePre({ kind: "call", amount: you.toCall })}
                >
                  {t("poker.call", { n: fmt(you.toCall) })}
                </button>
              )}
            </div>
          )}
          {!myTurn && view.currentBet > 0 && (
            <div className="flex justify-center">
              <span className="amount-tag tabular-nums">{t("poker.currentBet", { n: fmt(view.currentBet) })}</span>
            </div>
          )}
        </div>
      )}

      <details className="poker-drawer" onToggle={(e) => setDrawerOpen(e.currentTarget.open)}>
        <summary>{t("gx.poker.drawer")}</summary>
        {drawerOpen && (
          <div className="poker-drawer-body">
            <section aria-labelledby="ph-title">
              <h3 id="ph-title">{t("gx.poker.history")}</h3>
              {history.length === 0 ? (
                <p className="action-hint">{t("gx.poker.historyEmpty")}</p>
              ) : (
                <ol className="ph-list">
                  {history.map((h) => (
                    <li key={h.handNumber}>
                      <span className="ph-num tabular-nums">{t("gx.poker.handN", { n: h.handNumber })}</span>
                      <span className="ph-board" aria-label={h.board.join(" ")}>
                        {h.board.map((c) => (
                          <PlayingCard key={c} card={c} size="xs" />
                        ))}
                      </span>
                      <span className="ph-result tabular-nums">
                        {h.awards.map((a, i) => (
                          <span key={i}>
                            {t("poker.won", { name: name(a.seat), amount: fmt(a.amount) })}
                            {a.category ? ` · ${t(`poker.hands.${a.category}`)}` : ""}
                          </span>
                        ))}
                        {h.uncontested && <span className="action-hint">{t("gx.poker.uncontested")}</span>}
                      </span>
                    </li>
                  ))}
                </ol>
              )}
            </section>
            <section aria-labelledby="pset-title">
              <h3 id="pset-title">{t("gx.poker.settings")}</h3>
              <fieldset className="deck-choice">
                <legend>{t("gx.poker.deck")}</legend>
                {(["two", "four"] as const).map((d) => (
                  <label key={d}>
                    <input type="radio" name="poker-deck" value={d} checked={deck === d} onChange={() => chooseDeck(d)} />
                    {d === "two" ? t("gx.poker.deckTwo") : t("gx.poker.deckFour")}
                  </label>
                ))}
              </fieldset>
            </section>
          </div>
        )}
      </details>
    </div>
  );
}

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Minus, Plus } from "lucide-react";
import type { PokerAction, PokerView } from "@corpo/game-engine/games/poker";
import { useT } from "../../i18n";
import { PlayingCard } from "../cards";
import { betPresets, bestHandPreview, resolvePreAction, wagerAction, type PreAction, type PresetId } from "./pokerUi";
import { fmt } from "./Seat";

const PRESET_KEYS: Record<PresetId, string> = {
  min: "ui.minBet",
  half: "ui.halfPot",
  twoThirds: "gx.poker.twoThirdsPot",
  threeQuarters: "gx.poker.threeQuartersPot",
  pot: "ui.fullPot",
  allin: "poker.allin",
};

/** How long the buttons stay locked after a click if the server never answers. */
const SEND_TIMEOUT_MS = 4000;

export interface BetPanelProps {
  view: PokerView;
  mySeat: number;
  onAction(action: Record<string, unknown>): void;
}

/**
 * The viewer's action panel. Its three rows never change height between turns, so the buttons
 * stay where the thumb is: a line about the hand, the bet size, then the actions. On another
 * player's turn the same places hold the pre-select buttons.
 */
export function BetPanel({ view, mySeat, onAction }: BetPanelProps) {
  const t = useT();
  const you = view.you;
  const me = view.players[mySeat];
  const myTurn = view.toAct !== null && view.toAct === mySeat;
  const range = myTurn ? (you?.raise ?? null) : null;
  const [amount, setAmount] = useState(range?.min ?? 0);
  const [draft, setDraft] = useState<string | null>(null);
  const [pre, setPre] = useState<PreAction | null>(null);
  const [sentKey, setSentKey] = useState<string | null>(null);
  const autoSent = useRef<string | null>(null);

  // One click sends one action: the buttons lock until the table moves on.
  const turnKey = `${view.handNumber}-${view.phase}-${view.currentBet}-${view.toAct}`;
  const busy = sentKey === turnKey;
  useEffect(() => {
    if (!sentKey) return;
    const id = setTimeout(() => setSentKey(null), SEND_TIMEOUT_MS);
    return () => clearTimeout(id);
  }, [sentKey]);

  useEffect(() => {
    if (range) setAmount(range.min);
    setDraft(null);
  }, [range?.min, range?.max, turnKey]); // eslint-disable-line react-hooks/exhaustive-deps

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
    setPre(null);
    if (autoSent.current === turnKey) return;
    const action = resolvePreAction(pre, view);
    if (action) {
      autoSent.current = turnKey;
      setSentKey(turnKey);
      onAction(action);
    }
  }, [myTurn, pre, view, onAction, turnKey]);

  if (!me || !you) return null;

  const send = (action: PokerAction) => {
    if (busy) return;
    setSentKey(turnKey);
    onAction(action);
  };

  const clamp = (v: number) => (range ? Math.max(range.min, Math.min(range.max, Math.round(v))) : v);
  const pending = range ? clamp(amount) : null;
  const presets = range ? betPresets(view) : [];
  const opening = view.currentBet === 0;
  const pendingAllIn = pending !== null && you.allInTo === pending;
  const extraAllIn = myTurn && you.allInTo !== null && !presets.some((p) => p.id === "allin") && you.allInTo !== pending;
  const callAllIn = you.toCall > 0 && you.toCall >= me.chips;
  const step = Math.max(1, view.blinds.big);
  const fill = range && range.max > range.min && pending !== null ? ((pending - range.min) / (range.max - range.min)) * 100 : 0;
  const preview = bestHandPreview(view);
  const omaha = view.variant === "omaha";
  const out = me.folded || me.busted || you.hole.length === 0;
  const canPreAct = !myTurn && view.toAct !== null && view.phase !== "over" && !out && !me.allIn;
  const togglePre = (p: PreAction) => setPre((cur) => (cur && cur.kind === p.kind ? null : p));
  const commitDraft = () => {
    if (draft === null) return;
    const v = Number(draft.replace(/[^\d]/g, ""));
    if (Number.isFinite(v) && v > 0) setAmount(clamp(v));
    setDraft(null);
  };

  return (
    <section className="pk-panel" data-turn={myTurn || undefined} aria-label={t("gx.poker.yourMove")} aria-busy={busy || undefined}>
      {/* Row A: what you hold and what it costs */}
      <div className="pk-panel-info">
        {preview ? (
          <span className="pk-best" aria-live="polite">
            <span className="pk-best-name">
              {t("gx.poker.bestHand")}: <b>{t(`poker.hands.${preview.category}`)}</b>
            </span>
            <span className="pk-best-cards" aria-label={preview.cards.join(" ")}>
              {preview.hole.map((c) => (
                <PlayingCard key={c} card={c} size="mini" highlight="used" />
              ))}
              <span className="pk-best-plus" aria-hidden="true">
                +
              </span>
              {preview.board.map((c) => (
                <PlayingCard key={c} card={c} size="mini" />
              ))}
            </span>
          </span>
        ) : omaha && !out ? (
          <span className="pk-hint">{t("gx.poker.omahaHint")}</span>
        ) : !myTurn ? (
          <span className="pk-hint">{t("gx.poker.waitTurn")}</span>
        ) : null}
        <span className="pk-cost">
          {myTurn && (you.toCall > 0 ? t("poker.toCall", { n: fmt(you.toCall) }) : t("gx.poker.noBetToCall"))}
          {myTurn && range && view.structure === "pot_limit" && <span className="pk-pill">{t("gx.poker.potLimitMax", { n: fmt(range.max) })}</span>}
          {!myTurn && view.currentBet > 0 && t("poker.currentBet", { n: fmt(view.currentBet) })}
        </span>
      </div>

      {/* Row B: bet size on your turn; pre-actions while you wait */}
      {myTurn && range && range.max > range.min ? (
        <div className="pk-panel-size">
          <div className="pk-presets" role="group" aria-label={t("gx.poker.sizing")}>
            {presets.map((p) => (
              <button key={p.id} type="button" className="pk-preset" aria-pressed={pending === p.to} title={fmt(p.to)} disabled={busy} onClick={() => setAmount(p.to)}>
                <span>{t(PRESET_KEYS[p.id])}</span>
                <small>{fmt(p.to)}</small>
              </button>
            ))}
          </div>
          <div className="pk-slider">
            <span className="pk-slider-box">
              <input
                type="text"
                inputMode="numeric"
                className="pk-amount"
                value={draft ?? String(pending ?? "")}
                disabled={busy}
                onChange={(e) => setDraft(e.target.value)}
                onBlur={commitDraft}
                onKeyDown={(e) => {
                  if (e.key === "Enter") commitDraft();
                }}
                aria-label={opening ? t("poker.bet") : t("poker.raise")}
              />
              <span className="pk-range">
                <input
                  type="range"
                  min={range.min}
                  max={range.max}
                  step={1}
                  value={pending ?? range.min}
                  disabled={busy}
                  onChange={(e) => setAmount(Number(e.target.value))}
                  style={{ "--fill": `${fill.toFixed(1)}%` } as CSSProperties}
                  aria-label={opening ? t("poker.bet") : t("poker.raise")}
                  aria-valuetext={fmt(pending ?? range.min)}
                />
                <span className="pk-range-ends" aria-hidden="true">
                  <span>{fmt(range.min)}</span>
                  <span>{fmt(range.max)}</span>
                </span>
              </span>
            </span>
            <button type="button" className="pk-step" aria-label={t("gx.poker.less")} disabled={busy || pending === range.min} onClick={() => setAmount(clamp((pending ?? range.min) - step))}>
              <Minus size={16} aria-hidden="true" />
            </button>
            <button type="button" className="pk-step" aria-label={t("gx.poker.more")} disabled={busy || pending === range.max} onClick={() => setAmount(clamp((pending ?? range.min) + step))}>
              <Plus size={16} aria-hidden="true" />
            </button>
          </div>
        </div>
      ) : canPreAct ? (
        <div className="pk-panel-size" data-pre>
          <div className="pk-presets" role="group" aria-label={t("gx.poker.preActions")}>
            <button type="button" className="pk-preset" aria-pressed={pre?.kind === "checkFold"} onClick={() => togglePre({ kind: "checkFold" })}>
              <span>{t("gx.poker.checkFold")}</span>
            </button>
            {you.toCall === 0 ? (
              <button type="button" className="pk-preset" aria-pressed={pre?.kind === "check"} onClick={() => togglePre({ kind: "check" })}>
                <span>{t("poker.check")}</span>
              </button>
            ) : (
              <button type="button" className="pk-preset" aria-pressed={pre?.kind === "call"} onClick={() => togglePre({ kind: "call", amount: you.toCall })}>
                <span>{t("poker.call", { n: fmt(you.toCall) })}</span>
              </button>
            )}
          </div>
        </div>
      ) : null}

      {/* Row C: the actions, each with its amount */}
      {(myTurn || busy) && (
        <div className="pk-actions" role="group" aria-label={t("gx.poker.yourMove")}>
          {myTurn ? (
            <>
              <button type="button" className="pk-act" data-kind="fold" disabled={busy} onClick={() => send({ type: "fold" })}>
                {t("poker.fold")}
              </button>
              {you.canCheck ? (
                <button type="button" className="pk-act" data-kind="check" disabled={busy} onClick={() => send({ type: "check" })}>
                  {t("poker.check")}
                </button>
              ) : (
                <button type="button" className="pk-act" data-kind="call" disabled={busy} onClick={() => send({ type: "call" })}>
                  {callAllIn ? t("gx.poker.allInFor", { n: fmt(you.allInTo ?? me.street + me.chips) }) : t("poker.call", { n: fmt(you.toCall) })}
                </button>
              )}
              {pending !== null && (
                <button type="button" className="pk-act" data-kind={pendingAllIn ? "allin" : "raise"} disabled={busy} onClick={() => send(wagerAction(view, pending))}>
                  {pendingAllIn ? t("gx.poker.allInFor", { n: fmt(pending) }) : opening ? t("gx.poker.betTo", { n: fmt(pending) }) : t("gx.poker.raiseTo", { n: fmt(pending) })}
                </button>
              )}
              {extraAllIn && you.allInTo !== null && (
                <button type="button" className="pk-act" data-kind="allin" disabled={busy} onClick={() => send({ type: "allin" })}>
                  {t("gx.poker.allInFor", { n: fmt(you.allInTo) })}
                </button>
              )}
            </>
          ) : null}
          {busy && (
            <span className="pk-sending" role="status">
              {t("gx.poker.sending")}
            </span>
          )}
        </div>
      )}
    </section>
  );
}

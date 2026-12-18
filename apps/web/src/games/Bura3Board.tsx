import { useEffect, useRef, useState } from "react";
import { Award, Crown, EyeOff, Flame, Handshake, Swords, Timer, Trophy, X } from "lucide-react";
import type { Bura3View } from "@corpo/game-engine/games/bura3";
import { useT } from "../i18n";
import { PlayingCard } from "./cards";
import { sortHand } from "./cardOrder";
import { BuraTrick, CapturedPile, Meter, OpponentHand, owedCards, rememberSelection, Stock } from "./buraParts";
import { useSeatName, type BoardProps } from "./common";
import { BuraRulesButton } from "./BuraRules";
import { GameHud, HudFact, TrumpFact } from "./ui/GameHud";
import { GameNotification, type TableNotice } from "./ui/GameNotification";
import { GameTable } from "./ui/GameTable";
import { seatRect, sweepTo } from "./ui/motion";
import { PlayerHand } from "./ui/PlayerHand";
import { PlayerSeat, SeatNumber } from "./ui/PlayerSeat";
import { TRICK_SWEEP_MS, useTrickStage } from "./ui/useTrickStage";
import { bura3Cues } from "./sound/cues";
import { useGameSounds } from "./sound/useGameSounds";

type Play = NonNullable<Bura3View["trick"]>["plays"][number];

/**
 * Three-card Bura, one against one: colour call for the first move, the turned trump under the
 * stock, face-down surrender, var right after a trick (before refill), bura (any time), royal
 * bura, malutka modes and calls (davi … shashi: accept, counter-call or surrender).
 */
export default function Bura3Board({ view, mySeat, seats, deadline, onAction }: BoardProps<Bura3View>) {
  useGameSounds(view, mySeat, bura3Cues);
  const t = useT();
  const name = useSeatName(seats);
  const boardRef = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const me = mySeat ?? 0;
  const opp = 1 - me;
  const you = view.you;
  const myTurn = view.toAct !== null && view.toAct === mySeat;
  const responding = view.phase === "respond";
  const hand = sortHand(you?.hand ?? [], { order: "bura", trump: view.trump ?? undefined });
  // Against a malutka the leader tops up to three: only the missing cards are chosen.
  const need = responding ? owedCards(view.trick, me, hand.length) : 0;
  const toppingUp = responding && (view.trick?.plays.some((p) => p.seat === me) ?? false);
  const value = view.value ?? 1;
  const level = (v: number) => t(`gx.bura3.levels.${v}`);
  const offer = view.offer ?? null;
  const selection = selected.filter((c) => hand.includes(c));
  const sameSuit = selection.length > 0 && selection.every((c) => c[1] === selection[0]![1]);
  const maxLead = Math.min(3, view.players[opp]?.handCount ?? 3);

  const livePlays = (view.trick?.plays ?? []).map((p) => ({ ...p, card: `${p.seat}:${p.faceUp?.join("") ?? p.count}` }));
  const last = view.lastTrick ? { winner: view.lastTrick.winner, plays: view.lastTrick.plays.map((p) => ({ ...p, card: `${p.seat}:${p.faceUp?.join("") ?? p.count}` })) } : null;
  const { stage, plays, winner } = useTrickStage(livePlays, last);

  useEffect(() => {
    if (stage !== "collect" || winner === null) return;
    const els = Array.from(boardRef.current?.querySelectorAll<HTMLElement>("[data-trick-card]") ?? []);
    sweepTo(els, seatRect(boardRef.current, winner), TRICK_SWEEP_MS);
  }, [stage, winner]);

  const toggle = (c: string) => {
    setSelected((cur) => {
      const now = cur.filter((x) => hand.includes(x));
      if (now.includes(c)) return now.filter((x) => x !== c);
      if (view.phase === "lead" && now.length > 0 && now[0]![1] !== c[1]) return [c];
      if (view.phase === "lead" && now.length >= maxLead) return [...now.slice(1), c];
      if (responding && need > 0 && now.length >= need) return [...now.slice(1), c];
      return [...now, c];
    });
  };

  const submit = (type: "lead" | "beat" | "discard") => {
    rememberSelection(boardRef.current, selection);
    onAction({ type, cards: selection });
    setSelected([]);
  };

  // --- Hand and match results -------------------------------------------------------------
  const lh = view.lastHand;
  const handMessage = (() => {
    if (!lh) return null;
    const who = lh.winner !== null ? name(lh.winner) : "";
    const claimer = lh.claimer !== null ? name(lh.claimer) : who;
    const base =
      lh.reason === "var" || lh.reason === "false_var"
        ? t(`gx.bura3.result.${lh.reason}`, { name: claimer, points: lh.claimedPoints ?? 0 })
        : lh.reason === "points"
          ? t("gx.bura3.result.points", { name: who, points: lh.winner !== null ? (lh.points[lh.winner] ?? 0) : 0 })
          : lh.reason === "draw"
            ? t("gx.bura3.result.draw", { a: lh.points[0] ?? 0, b: lh.points[1] ?? 0 })
            : t(`gx.bura3.result.${lh.reason}`, { name: who, loser: claimer });
    return lh.winner !== null && (lh.value ?? 0) > 0 ? `${base} · ${t("gx.bura3.result.value", { name: who, n: lh.value ?? 1 })}` : base;
  })();
  const hiddenReveal = lh?.hidden ? [0, 1].filter((s) => (lh.hidden![s] ?? []).length > 0) : [];

  const matchMessage = (() => {
    const m = view.matchEnd;
    if (!m) return null;
    const loser = m.by ?? 1 - m.winner;
    return t(`gx.bura3.match.${m.reason}`, { name: name(loser), winner: name(m.winner) });
  })();

  const pick = view.colorPick;
  const colorMessage = pick
    ? pick.correct === null
      ? t("gx.bura3.colorTimeout", { starter: name(pick.starter) })
      : t(pick.correct ? "gx.bura3.colorRight" : "gx.bura3.colorWrong", { name: name(pick.seat), color: t(`gx.bura3.colors.${pick.color}`), starter: name(pick.starter) })
    : null;

  const freshDeal = view.players.every((p) => p.capturedCount === 0) && !view.trick;
  const handNotice: TableNotice | null = lh && handMessage ? { id: `hand-${lh.handNumber}`, tone: "gold", icon: <Award size={15} />, text: handMessage } : null;
  const colorNotice: TableNotice | null = colorMessage && freshDeal && view.phase === "lead" ? { id: `color-${view.handNumber}`, tone: "info", icon: <Crown size={15} />, text: colorMessage } : null;
  const trickNotice: TableNotice | null =
    stage === "won" && winner !== null ? { id: `trick-${plays.map((p) => p.card).join("|")}`, tone: winner === mySeat ? "win" : "info", icon: <Crown size={15} />, text: t("table.takesTrick", { name: name(winner) }) } : null;
  // A new deal starts at once (the hand's winner leads), so the last hand's result shows on the fresh deal.
  const notice = trickNotice ?? colorNotice ?? (view.phase === "color" || view.phase === "over" || (freshDeal && view.handNumber > 1) ? handNotice : null);

  const knownPts = you?.knownPoints ?? null;

  function seat(s: number) {
    const p = view.players[s]!;
    return (
      <PlayerSeat seat={s} seats={seats} active={view.toAct === s} deadline={deadline} you={s === mySeat} cards={s !== mySeat ? p.handCount : undefined}>
        <SeatNumber value={`${view.scores[s]}/${view.targetPoints}`} tone="gold" />
        <CapturedPile count={p.capturedCount} label={t("bura.pile", { n: p.capturedCount })} />
        {p.hiddenCount > 0 && (
          <span className="pbura-hidden" title={t("gx.bura3.hiddenHint")} aria-label={`${t("gx.bura3.hidden", { n: p.hiddenCount })} — ${t("gx.bura3.hiddenHint")}`}>
            <EyeOff size={12} aria-hidden="true" />
            <b>{p.hiddenCount}</b>
          </span>
        )}
      </PlayerSeat>
    );
  }

  let centre;
  if (view.phase === "over") {
    centre = (
      <div className="pstage-wait" data-tone="gold">
        <Trophy size={16} /> {matchMessage ?? t("table.wins", { name: name(view.scores[0]! > view.scores[1]! ? 0 : 1) })}
      </div>
    );
  } else if (offer) {
    centre = (
      <div className="pstage-wait" data-tone="gold">
        <Handshake size={15} /> {t("gx.bura3.offered", { name: name(offer.by), level: level(offer.to), n: offer.to })}
      </div>
    );
  } else if (view.phase === "color") {
    centre = (
      <div className="pbura-colorcall">
        {handMessage && (
          <div className="pstage-wait" data-tone="gold">
            <Award size={15} /> {handMessage}
          </div>
        )}
        {hiddenReveal.length > 0 && (
          <div className="pbura-reveal" aria-label={t("gx.bura3.revealed")}>
            <span className="pj-plaque-label">{t("gx.bura3.revealed")}</span>
            {hiddenReveal.map((s) => (
              <span key={s} className="pbura-reveal-row">
                <span>{name(s)}</span>
                {lh!.hidden![s]!.map((c) => (
                  <PlayingCard key={c} card={c} size="pile" />
                ))}
              </span>
            ))}
          </div>
        )}
        {view.chooser !== mySeat && (
          <div className="pstage-wait">
            {t("gx.bura3.colorWait", { name: name(view.chooser ?? 0) })}
          </div>
        )}
      </div>
    );
  } else if (view.toAct !== null) {
    centre = myTurn ? (
      <div className="pstage-wait" data-tone="teal">
        {t("table.yourMove")}
      </div>
    ) : (
      <div className="pstage-wait">{t("table.isPlaying", { name: name(view.toAct) })}</div>
    );
  }

  const clock = view.clock ? t("gx.bura3.clock", { turn: Math.round(view.clock.turnMs / 1000), bank: Math.round(view.clock.bankMs / 1000) }) : null;

  return (
    <div className="pboard" data-game="bura3" ref={boardRef}>
      <GameHud
        toAct={view.toAct}
        mySeat={mySeat}
        seats={seats}
        flags={view.crawford && view.phase !== "over" ? <HudFact value={t("gx.bura3.crawford")} tone="danger" title={t("gx.bura3.crawfordHint")} /> : undefined}
        chips={
          <>
            <HudFact value={t("game.hand", { n: view.handNumber })} optional />
            <HudFact label={t("table.target", { n: view.targetPoints })} value={`${view.scores[me]} : ${view.scores[opp]}`} tone="gold" />
            <HudFact label={t("gx.bura3.value")} value={`×${value} · ${level(value)}`} tone={value > 1 ? "warn" : undefined} />
            <TrumpFact suit={view.trump} pending={view.trump === null} />
            {clock && <HudFact value={<><Timer size={12} aria-hidden="true" /> {clock}</>} optional />}
          </>
        }
        actions={
          <BuraRulesButton
            kind="bura3"
            rules={{
              targetPoints: view.targetPoints,
              gameType: view.gameType,
              malutkaMode: view.malutkaMode,
              royalBura: view.royalBura,
            }}
          />
        }
      />

      <GameTable shape="duel" label={t("games.bura3.name")} overlay={<GameNotification notice={notice} />}>
        <div className="pbura-grid" data-players="2">
          <div className="pbura-seat" data-pos="n">
            {seat(opp)}
            <OpponentHand count={view.players[opp]?.handCount ?? 0} label={t("table.cardsInHand", { n: view.players[opp]?.handCount ?? 0 })} />
          </div>
          <div className="pbura-center">
            <Stock trumpCard={view.trumpCard} count={view.stockCount} />
            <div className="pbura-stage">
              {stage !== "idle" ? (
                <BuraTrick
                  plays={plays as Play[]}
                  bestSeat={stage === "live" ? (view.trick?.bestSeat ?? null) : winner}
                  stage={stage}
                  posOf={(s) => (s === opp ? "n" : "s")}
                  labelOf={(s) => name(s)}
                  scope={boardRef}
                  animate={mounted}
                  layout="duel"
                />
              ) : (
                centre
              )}
            </div>
            <div className="pbura-info">
              <span className="pj-plaque-label">{t("game.score")}</span>
              <b className="pbura-score" aria-label={`${name(me)} ${view.scores[me]}, ${name(opp)} ${view.scores[opp]}`}>
                {view.scores[me]}:{view.scores[opp]}
              </b>
              <span className="pbura-values">{t("table.target", { n: view.targetPoints })}</span>
              {knownPts !== null && <Meter value={knownPts} max={31} tone={knownPts >= 31 ? "gold" : "brand"} label={`${t("ui.toward31")} · ${t("bura.knownPoints", { n: knownPts })}`} />}
              {you && you.hiddenInPile > 0 && <span className="pbura-values">{t("gx.bura3.hidden", { n: you.hiddenInPile })}</span>}
            </div>
          </div>
          <div className="pbura-seat" data-pos="s">
            {seat(me)}
          </div>
        </div>
      </GameTable>

      {mySeat !== null && you && (
        <div className="pdock">
          {/* A bura may be shown at any time, also out of turn. */}
          {you.canBura && (
            <div className="pactions" role="group" aria-label={t("gx.bura3.buraHint")}>
              <span className="pactions-hint">{t("gx.bura3.buraHint")}</span>
              <button className="btn-gold btn-lg px-7" onClick={() => onAction({ type: "bura" })}>
                <Flame size={16} /> {t("gx.bura3.bura")}
              </button>
            </div>
          )}

          {myTurn && view.phase === "color" && (
            <div className="pactions" role="group" aria-label={t("gx.bura3.colorTitle")}>
              <span className="pactions-hint">{t("gx.bura3.colorTitle")}</span>
              <button className="btn-danger btn-lg px-8" onClick={() => onAction({ type: "color", color: "red" })}>
                {t("gx.bura3.red")}
              </button>
              <button className="btn-secondary btn-lg px-8" onClick={() => onAction({ type: "color", color: "black" })}>
                {t("gx.bura3.black")}
              </button>
            </div>
          )}

          {myTurn && view.phase === "offer" && offer && (
            <div className="pactions" role="group" aria-label={t("gx.bura3.offered", { name: name(offer.by), level: level(offer.to), n: offer.to })}>
              <span className="pactions-hint">
                {t("gx.bura3.offered", { name: name(offer.by), level: level(offer.to), n: offer.to })} · {t("gx.bura3.refuseWarn", { n: value })}
              </span>
              <button className="btn-primary btn-lg px-7" onClick={() => onAction({ type: "accept" })}>
                <Handshake size={16} /> {t("gx.bura3.accept")}
              </button>
              {offer.to < 6 && (
                <button className="btn-gold btn-lg px-6" onClick={() => onAction({ type: "counter" })}>
                  <Flame size={16} /> {t("gx.bura3.counter", { level: level(offer.to + 1), n: offer.to + 1 })}
                </button>
              )}
              <button className="btn-danger btn-lg px-6" onClick={() => onAction({ type: "refuse" })}>
                <X size={16} /> {t("gx.bura3.refuse", { n: value })}
              </button>
            </div>
          )}

          {view.phase === "var" && (you.canVar || myTurn) && (
            <div className="pactions" role="group" aria-label={t("gx.bura3.varWindow")}>
              <span className="pactions-hint">{t("gx.bura3.varWindow")}</span>
              {you.canVar && (
                <button className="btn-gold btn-lg px-6" title={t("gx.bura3.varHint")} onClick={() => onAction({ type: "var" })}>
                  <Trophy size={15} /> {t("gx.bura3.var")}
                </button>
              )}
              {myTurn && (
                <button className="btn-secondary btn-lg px-6" title={t("gx.bura3.varContinueHint")} onClick={() => onAction({ type: "pass" })}>
                  {t("gx.bura3.varContinue")}
                </button>
              )}
            </div>
          )}

          {myTurn && (view.phase === "lead" || view.phase === "respond") && (
            <div className="pactions" role="group" aria-label={t("table.selectHint")}>
              {view.phase === "lead" && (
                <>
                  <span className="pactions-hint">
                    {t("bura.select")}
                    {selection.length > 0 && sameSuit ? ` · ${t("ui.selectedCount", { n: selection.length })}` : ""}
                  </span>
                  <button className="btn-primary btn-lg px-8" disabled={!sameSuit || selection.length > maxLead} onClick={() => submit("lead")}>
                    <Swords size={16} /> {t("bura.lead")}
                  </button>
                </>
              )}
              {responding && (
                <>
                  <span className="pactions-hint">
                    {toppingUp ? t("bura.topUp", { n: need, total: view.trick?.count ?? need }) : t("bura.selectRespond", { n: need })} ({t("ui.selectedCount", { n: selection.length })})
                  </span>
                  <button className="btn-primary btn-lg px-7" disabled={selection.length !== need} onClick={() => submit("beat")}>
                    {t("bura.beat")}
                  </button>
                  <button className="btn-secondary btn-lg px-6" disabled={selection.length !== need} onClick={() => submit("discard")}>
                    <EyeOff size={15} /> {t("bura.discard")}
                  </button>
                  {you.malutka && (
                    <button
                      className="btn-gold btn-lg px-6"
                      title={t("bura.malutkaHint3")}
                      onClick={() => {
                        rememberSelection(boardRef.current, you.malutka!);
                        onAction({ type: "malutka", cards: you.malutka });
                      }}
                    >
                      {t("bura.malutka")}
                    </button>
                  )}
                </>
              )}
              {you.canOffer && (
                <button className="btn-secondary btn-lg px-6" onClick={() => onAction({ type: "offer" })}>
                  <Handshake size={15} /> {t("gx.bura3.offer", { level: level(value + 1), n: value + 1 })}
                </button>
              )}
            </div>
          )}

          <PlayerHand
            label={t("game.yourHand")}
            mode="select"
            dealKey={view.handNumber}
            active={myTurn && (view.phase === "lead" || view.phase === "respond")}
            onPick={toggle}
            cards={hand.map((c) => ({ card: c, selected: selection.includes(c) }))}
          />
        </div>
      )}
    </div>
  );
}

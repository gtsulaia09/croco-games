import { useEffect, useRef, useState } from "react";
import { Award, Crown, Flame, Hand, ShieldAlert, Swords, Trophy } from "lucide-react";
import type { Bura5View } from "@croco/game-engine/games/bura5";
import { useT } from "../i18n";
import { sortHand } from "./cardOrder";
import { BuraTrick, CapturedPile, Meter, OpponentHand, rememberSelection, Stock, type BuraPos } from "./buraParts";
import { PlayingCard } from "./cards";
import { useSeatName, type BoardProps } from "./common";
import { BuraRulesButton } from "./BuraRules";
import { GameHud, HudFact, TrumpFact } from "./ui/GameHud";
import { GameNotification, type TableNotice } from "./ui/GameNotification";
import { GameTable } from "./ui/GameTable";
import { seatRect, sweepTo } from "./ui/motion";
import { PlayerHand } from "./ui/PlayerHand";
import { PlayerSeat, SeatNumber } from "./ui/PlayerSeat";
import { TRICK_SWEEP_MS, useTrickStage } from "./ui/useTrickStage";
import "./bura5.css";
import { bura5Cues } from "./sound/cues";
import { useGameSounds } from "./sound/useGameSounds";

const MAX_VALUE = 6;
const VAR_POINTS = 61;
type Play = NonNullable<Bura5View["trick"]>["plays"][number];

/**
 * 5-Card Bura, 1 v 1 or 2 v 2 (partners opposite): colour call, face-up tricks, var at 61,
 * malutka / bura (also out of turn), calls (accept, counter-call, surrender) and the Crawford hand.
 */
export default function Bura5Board({ view, mySeat, seats, deadline, onAction }: BoardProps<Bura5View>) {
  useGameSounds(view, mySeat, bura5Cues);
  const t = useT();
  const name = useSeatName(seats);
  const boardRef = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const four = view.players === 4;
  const me = mySeat ?? 0;
  const myTeam = me % 2;
  const you = view.you;
  const myTurn = view.toAct !== null && view.toAct === mySeat;
  const responding = view.phase === "respond";
  const hand = sortHand(you?.hand ?? [], { order: "bura", trump: view.trump ?? undefined });
  const selection = selected.filter((c) => hand.includes(c));
  const sameSuit = selection.length > 0 && selection.every((c) => c[1] === selection[0]![1]);
  const maxLead = Math.min(5, ...view.seats.map((s) => s.handCount));
  const already = view.trick?.plays.find((p) => p.seat === me)?.count ?? 0;
  const need = responding && view.trick ? Math.max(0, Math.min(view.trick.count - already, hand.length)) : 0;
  const toppingUp = responding && already > 0;
  const level = (v: number) => t(`gx.bura5.levels.${v}`);

  const teamName = (team: number) => {
    if (!four) return name(team);
    if (mySeat === null) return t("gx.bura5.team", { a: name(team), b: name(team + 2) });
    return team === myTeam ? t("gx.bura5.us") : t("gx.bura5.them");
  };

  const key = (p: Play) => `${p.seat}:${p.faceUp.join("")}`;
  const livePlays = (view.trick?.plays ?? []).map((p) => ({ ...p, card: key(p) }));
  const last = view.lastTrick ? { winner: view.lastTrick.winner, plays: view.lastTrick.plays.map((p) => ({ ...p, card: key(p) })) } : null;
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
      if (view.phase === "lead") {
        if (now.length > 0 && now[0]![1] !== c[1]) return [c];
        if (now.length >= maxLead) return [...now.slice(1), c];
        return [...now, c];
      }
      if (responding && need > 0 && now.length >= need) return [...now.slice(1), c];
      return [...now, c];
    });
  };

  const play = (type: "lead" | "beat" | "discard" | "malutka", cards: string[]) => {
    rememberSelection(boardRef.current, cards);
    onAction({ type, cards });
    setSelected([]);
  };

  // ── Messages ────────────────────────────────────────────────────────────
  const lh = view.lastHand;
  const handMessage = (() => {
    if (!lh) return null;
    const team = lh.winnerTeam === null ? "" : teamName(lh.winnerTeam);
    const by = lh.by === null ? "" : name(lh.by);
    const pts = lh.by === null ? 0 : lh.points[lh.by % 2]!;
    switch (lh.reason) {
      case "var":
        return t("gx.bura5.resultVar", { name: by, points: pts, team, n: lh.value });
      case "false_var":
        return t("gx.bura5.resultFalseVar", { name: by, points: pts, team, n: lh.value });
      case "bura":
        return t("gx.bura5.resultBura", { name: by, team, n: lh.value });
      case "surrender":
        return t("gx.bura5.resultSurrender", { name: by, team, n: lh.value });
      case "refused":
        return t("gx.bura5.resultRefused", { name: by, team });
      case "draw":
        return t("gx.bura5.resultDraw");
      default:
        return t("gx.bura5.resultPoints", { team, points: lh.winnerTeam === null ? 0 : lh.points[lh.winnerTeam]!, n: lh.value });
    }
  })();
  const color = view.color;
  const colorMessage = color
    ? t(color.correct ? "gx.bura5.colorRight" : "gx.bura5.colorWrong", {
        name: name(color.chooser),
        color: t(`gx.bura5.${color.guess}`),
        actual: t(`gx.bura5.${color.actual}`),
        starter: name(color.starter),
      })
    : null;

  const freshHand = view.seats.every((p) => p.capturedCount === 0) && !view.trick;
  const handNotice: TableNotice | null = lh && handMessage ? { id: `hand-${lh.handNumber}`, tone: "gold", icon: <Award size={15} />, text: handMessage } : null;
  const trickNotice: TableNotice | null =
    stage === "won" && winner !== null
      ? { id: `trick-${plays.map((p) => p.card).join("|")}`, tone: mySeat !== null && winner % 2 === myTeam ? "win" : "info", icon: <Crown size={15} />, text: t("table.takesTrick", { name: name(winner) }) }
      : null;
  const notice = view.phase === "over" ? handNotice : view.phase === "color" ? (handNotice ?? trickNotice) : freshHand ? handNotice : trickNotice;

  // ── Seats ───────────────────────────────────────────────────────────────
  const posOf = (s: number): BuraPos => {
    if (!four) return s === me ? "s" : "n";
    const rel = (s - me + 4) % 4;
    return rel === 0 ? "s" : rel === 1 ? "w" : rel === 2 ? "n" : "e";
  };

  function renderSeat(s: number, layout: "row" | "column") {
    const p = view.seats[s]!;
    const ours = mySeat !== null && s % 2 === myTeam;
    const pts = view.handPoints[s % 2]!;
    return (
      <div className="pb5-seat" data-team={s % 2} data-ours={ours ? "true" : "false"}>
        <PlayerSeat seat={s} seats={seats} active={view.toAct === s} deadline={deadline} you={s === mySeat} layout={layout} cards={four && s !== mySeat ? p.handCount : undefined}>
          {!four && <SeatNumber value={`${view.scores[s % 2]}/${view.targetPoints}`} tone="gold" />}
          {/* Narrow phones show the hand points here instead of the meters panel */}
          {!four && (
            <span className="pb5-seat-pts" title={`${t("gx.bura5.handPoints")}: ${pts} / ${t("gx.bura5.toVar")}`}>
              <SeatNumber value={`${pts}/${VAR_POINTS}`} tone={pts >= VAR_POINTS ? "good" : "muted"} />
            </span>
          )}
          {four && s !== mySeat && (
            <span className="pseat-flag" data-tone={ours ? "team" : "info"}>
              {ours ? t("gx.bura5.partner") : t("gx.bura5.them")}
            </span>
          )}
          <CapturedPile count={p.capturedCount} label={`${t("gx.bura5.taken")}: ${p.capturedCount} · ${t("gx.bura5.handPoints")}: ${pts}`} />
        </PlayerSeat>
        {!four && s !== mySeat && <OpponentHand count={p.handCount} label={t("table.cardsInHand", { n: p.handCount })} />}
      </div>
    );
  }

  // ── Centre ──────────────────────────────────────────────────────────────
  const offer = view.offer;
  let centre;
  if (view.phase === "over") {
    const champ = view.matchWinner ?? (view.scores[0] > view.scores[1] ? 0 : 1);
    centre = (
      <div className="pstage-wait" data-tone="gold">
        <Trophy size={16} /> {t("gx.bura5.matchWon", { team: teamName(champ) })}
      </div>
    );
  } else if (view.phase === "color") {
    centre = (
      <div className="pstage-wait" data-tone={myTurn ? "teal" : undefined}>
        <Hand size={15} /> {myTurn ? t("gx.bura5.colorTitle") : t("gx.bura5.colorWait", { name: name(1) })}
      </div>
    );
  } else if (offer) {
    centre = (
      <div className="pstage-wait" data-tone="gold">
        <Swords size={15} /> {t("gx.bura5.offered", { name: name(offer.by), raise: level(offer.to), n: offer.to })}
      </div>
    );
  } else if (freshHand && colorMessage) {
    centre = (
      <div className="pstage-wait" data-tone="gold">
        <Hand size={15} /> {colorMessage}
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

  const ourSide = mySeat === null ? 0 : myTeam;
  const sides = [ourSide, 1 - ourSide];
  const info = (
    <div className="pb5-info" aria-label={t("gx.bura5.handPoints")}>
      <span className="pj-plaque-label">{t("gx.bura5.handPoints")}</span>
      {sides.map((team) => {
        const pts = view.handPoints[team]!;
        return (
          <Meter
            key={team}
            value={pts}
            max={VAR_POINTS}
            tone={pts >= VAR_POINTS ? "gold" : "brand"}
            title={`${teamName(team)} · ${pts} / ${t("gx.bura5.toVar")}`}
            label={
              <>
                <span className="pmeter-name">{teamName(team)}</span>
                <b>
                  {pts}/{VAR_POINTS}
                </b>
              </>
            }
          />
        );
      })}
      <details className="pb5-taken">
        <summary>{t("gx.bura5.taken")}</summary>
        {sides.map((team) => {
          const cards = view.seats.filter((s) => s.team === team).flatMap((s) => s.captured);
          return (
            <div key={team} className="pb5-taken-row">
              <span>{teamName(team)}</span>
              <div>
                {cards.map((c) => (
                  <PlayingCard key={c} card={c} size="mini" />
                ))}
              </div>
            </div>
          );
        })}
      </details>
    </div>
  );

  const stageEl = (
    <div className="pbura-stage">
      {stage !== "idle" ? (
        <BuraTrick
          plays={plays as Play[]}
          bestSeat={stage === "live" ? (view.trick?.bestSeat ?? null) : winner}
          stage={stage}
          posOf={posOf}
          labelOf={(s) => name(s)}
          scope={boardRef}
          animate={mounted}
          layout={four ? "cross" : "duel"}
        />
      ) : (
        centre
      )}
    </div>
  );

  const centerBlock = (
    <div className="pbura-center pb5-center" data-players={view.players}>
      <Stock trumpCard={view.trumpCard} count={view.stockCount} />
      {stageEl}
      {info}
    </div>
  );

  // ── Controls ────────────────────────────────────────────────────────────
  const myPoints = view.handPoints[myTeam]!;
  const extra = you && view.phase !== "over" && (you.canBura || you.malutka || you.canVar || you.canOffer);

  return (
    <div className="pboard" data-game="bura5" data-players={view.players} ref={boardRef}>
      <GameHud
        toAct={view.toAct}
        mySeat={mySeat}
        seats={seats}
        chips={
          <>
            <HudFact value={t("gx.bura5.hand", { n: view.handNumber })} optional />
            <HudFact
              label={t("table.target", { n: view.targetPoints })}
              value={`${view.scores[ourSide]} : ${view.scores[1 - ourSide]}`}
              tone="gold"
              title={`${teamName(ourSide)} : ${teamName(1 - ourSide)}`}
            />
            <HudFact label={t("gx.bura5.value")} value={`×${view.value} · ${level(view.value)}`} tone={view.value > 1 ? "warn" : undefined} />
            {view.crawford && <HudFact value={t("gx.bura5.crawford")} tone="danger" title={t("gx.bura5.crawfordHint")} />}
            <TrumpFact suit={view.trump} pending={view.trump === null} />
          </>
        }
        actions={
          <BuraRulesButton
            kind="bura5"
            rules={{
              targetPoints: view.targetPoints,
              gameType: view.gameType,
              malutkaMode: view.malutkaMode,
              malutkaAnySuit: view.malutkaAnySuit,
              teams: view.teams,
            }}
          />
        }
      />

      <GameTable shape={four ? "oval" : "duel"} label={t("games.bura5.name")} overlay={<GameNotification notice={notice} />}>
        {four ? (
          <div className="pj-grid pbura5-grid">
            <div data-area="n">{renderSeat((me + 2) % 4, "row")}</div>
            <div data-area="w">{renderSeat((me + 1) % 4, "column")}</div>
            <div data-area="e">{renderSeat((me + 3) % 4, "column")}</div>
            <div data-area="c">{centerBlock}</div>
            <div data-area="s">{renderSeat(me, "row")}</div>
          </div>
        ) : (
          <div className="pbura-grid" data-players="2">
            <div className="pbura-seat" data-pos="n">
              {renderSeat(1 - me, "row")}
            </div>
            {centerBlock}
            <div className="pbura-seat" data-pos="s">
              {renderSeat(me, "row")}
            </div>
          </div>
        )}
        {view.crawford && view.phase !== "over" && (
          <div className="pb5-crawford" role="status" title={t("gx.bura5.crawfordHint")}>
            <ShieldAlert size={14} /> {t("gx.bura5.crawford")}
          </div>
        )}
      </GameTable>

      {mySeat !== null && you && (
        <div className="pdock">
          {/* The action bars sit side by side when there is room (one row above the hand) */}
          <div className="pb5-bars">
            {myTurn && view.phase === "color" && (
              <div className="pactions" role="group" aria-label={t("gx.bura5.colorTitle")}>
                <span className="pactions-hint">{t("gx.bura5.colorHint")}</span>
                <button className="btn-danger btn-lg px-8" onClick={() => onAction({ type: "color", color: "red" })}>
                  ♥ ♦ {t("gx.bura5.red")}
                </button>
                <button className="btn-secondary btn-lg px-8" onClick={() => onAction({ type: "color", color: "black" })}>
                  ♠ ♣ {t("gx.bura5.black")}
                </button>
              </div>
            )}

            {myTurn && view.phase === "offer" && offer && (
              <div className="pactions" role="group" aria-label={t("gx.bura5.offered", { name: name(offer.by), raise: level(offer.to), n: offer.to })}>
                <span className="pactions-hint">{t("gx.bura5.offered", { name: name(offer.by), raise: level(offer.to), n: offer.to })}</span>
                <button className="btn-primary btn-lg px-7" onClick={() => onAction({ type: "accept" })}>
                  {t("gx.bura5.accept")}
                </button>
                {offer.to < MAX_VALUE && (
                  <button className="btn-gold btn-lg px-6" onClick={() => onAction({ type: "counter" })}>
                    {t("gx.bura5.counter", { raise: level(offer.to + 1), n: offer.to + 1 })}
                  </button>
                )}
                <button className="btn-danger btn-lg px-6" onClick={() => onAction({ type: "refuse" })}>
                  {t("gx.bura5.refuse", { n: view.value })}
                </button>
              </div>
            )}
            {!myTurn && view.phase === "offer" && offer && <div className="pactions-hint pb5-wait">{t("gx.bura5.offerWait", { name: name(offer.responder) })}</div>}

            {myTurn && view.phase === "lead" && (
              <div className="pactions" role="group" aria-label={t("gx.bura5.selectLead", { n: maxLead })}>
                <span className="pactions-hint">
                  {t("gx.bura5.selectLead", { n: maxLead })}
                  {selection.length > 0 && sameSuit ? ` · ${t("ui.selectedCount", { n: selection.length })}` : ""}
                </span>
                <button className="btn-primary btn-lg px-8" disabled={!sameSuit || selection.length > maxLead} onClick={() => play("lead", selection)}>
                  <Swords size={16} /> {t("gx.bura5.lead")}
                </button>
              </div>
            )}

            {myTurn && responding && (
              <div className="pactions" role="group" aria-label={t("gx.bura5.selectAnswer", { n: need })}>
                <span className="pactions-hint">
                  {toppingUp ? t("gx.bura5.topUp", { n: need }) : t("gx.bura5.selectAnswer", { n: need })} ({t("ui.selectedCount", { n: selection.length })})
                </span>
                <button className="btn-primary btn-lg px-7" disabled={selection.length !== need} onClick={() => play("beat", selection)}>
                  {four ? t("gx.bura5.beat") : t("gx.bura5.take")}
                </button>
                <button className="btn-secondary btn-lg px-6" disabled={selection.length !== need} title={t("gx.bura5.giveHint")} onClick={() => play("discard", selection)}>
                  {t("gx.bura5.give")}
                </button>
              </div>
            )}

            {extra && (
              <div className="pactions pb5-specials" role="group">
                {you.canBura && (
                  <button className="btn-gold btn-lg px-6" title={t("gx.bura5.buraHint")} onClick={() => onAction({ type: "bura" })}>
                    <Flame size={16} /> {t("gx.bura5.bura")}
                  </button>
                )}
                {you.malutka && (
                  <button className="btn-gold btn-lg px-6" title={t("gx.bura5.malutkaHint")} onClick={() => play("malutka", you.malutka!)}>
                    {myTurn ? t("gx.bura5.malutka") : t("gx.bura5.malutkaOutOfTurn")}
                  </button>
                )}
                {you.canVar && (
                  <button
                    className={myPoints >= VAR_POINTS ? "btn-gold btn-lg px-7" : "btn-secondary btn-lg px-6"}
                    title={myPoints >= VAR_POINTS ? t("gx.bura5.varHint") : t("gx.bura5.varWarn", { n: myPoints })}
                    onClick={() => onAction({ type: "var" })}
                  >
                    {t("gx.bura5.var")} · {myPoints}
                  </button>
                )}
                {you.canOffer && view.value < MAX_VALUE && (
                  <button className="btn-secondary btn-lg px-6" onClick={() => onAction({ type: "offer" })}>
                    {t("gx.bura5.offer", { raise: level(view.value + 1), n: view.value + 1 })}
                  </button>
                )}
              </div>
            )}
          </div>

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

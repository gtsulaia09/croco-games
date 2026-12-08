import { useCallback, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowLeftRight, Ban, Eye, Hand, Layers, Megaphone, RefreshCcw, RotateCcw, RotateCw, Shuffle, ShieldAlert, Sparkles, Trophy, X } from "lucide-react";
import {
  actionError,
  canPlayCard,
  COLORS,
  colorOf,
  isWild,
  swapTargets,
  tableFromView,
  valueOf,
  type Color,
  type UnoAction,
  type UnoLogEntry,
  type UnoView,
} from "@croco/game-engine/games/uno";
import { useT } from "../i18n";
import { opponentsOrder, useSeatName, type BoardProps } from "./common";
import { ColorSwatch, UnoCard, UnoFace, useErtiCardName } from "./unoCards";
import { ActionSheet } from "./ui/ActionSheet";
import { GameHud, HudFact } from "./ui/GameHud";
import { GameNotification, type TableNotice } from "./ui/GameNotification";
import { GameTable } from "./ui/GameTable";
import { flyIn, seatRect } from "./ui/motion";
import { PlayerHand } from "./ui/PlayerHand";
import { PlayerSeat, SeatNumber } from "./ui/PlayerSeat";
import "./uno.css";
import { unoCues } from "./sound/cues";
import { useGameSounds } from "./sound/useGameSounds";

const VALUE_ORDER = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "S", "R", "D", "WC", "WS", "WH", "W", "W4"];

/** Hand order (presentation only): colours grouped red, yellow, green, blue, then wild cards. */
export function sortErtiHand(hand: readonly string[]): string[] {
  const colorRank = (c: string) => {
    const col = colorOf(c);
    return col ? COLORS.indexOf(col) : COLORS.length;
  };
  return [...hand].sort((a, b) => colorRank(a) - colorRank(b) || VALUE_ORDER.indexOf(valueOf(a)) - VALUE_ORDER.indexOf(valueOf(b)) || a.localeCompare(b));
}

/** A wild card waiting for its colour (and, for Swap Hands, a player). */
interface WildChoice {
  card: string | null;
  color: Color | null;
}

/**
 * Erti (ერთი): match the colour, number or symbol of the top card, draw when nothing fits, call
 * "Erti!" on the last card. Every legality check comes from the engine's rulebook on this seat's
 * view (`actionError` / `canPlayCard`), so the board never offers a move the server refuses.
 */
export default function UnoBoard({ view, mySeat, seats, deadline, onAction }: BoardProps<UnoView>) {
  useGameSounds(view, mySeat, unoCues);
  const t = useT();
  const name = useSeatName(seats);
  const cardName = useErtiCardName();
  const boardRef = useRef<HTMLDivElement>(null);
  const table = useMemo(() => tableFromView(view), [view]);
  const me = mySeat;
  const you = view.you;
  const over = view.phase === "over";
  const myTurn = me !== null && view.turn === me;
  const amActor = me !== null && view.actors.includes(me);
  const hand = useMemo(() => sortErtiHand(you?.hand ?? []), [you?.hand]);
  const ok = useCallback((a: UnoAction) => me !== null && table !== null && actionError(table, me, a) === null, [me, table]);
  const colorName = (c: Color | null) => (c ? t(`gx.uno.colors.${c}`) : "—");

  const send = useCallback((a: UnoAction) => onAction(a as unknown as Record<string, unknown>), [onAction]);

  // ── Pending choices: a wild card's colour / swap target; the armed "Erti!" call ─────────────
  const [wild, setWild] = useState<WildChoice | null>(null);
  const [armed, setArmed] = useState(false);
  const sig = `${view.round}|${view.phase}|${view.turn}|${view.top}|${hand.length}`;
  const [sigSeen, setSigSeen] = useState(sig);
  if (sig !== sigSeen) {
    setSigSeen(sig);
    setWild(null);
    if (hand.length !== 2) setArmed(false);
  }
  const openingColor = myTurn && view.phase === "color";
  const choosing: WildChoice | null = openingColor ? (wild ?? { card: null, color: null }) : wild;
  const needsTarget = (card: string | null) => (card === null ? view.openingSwap : valueOf(card) === "WS" && hand.length > 1);
  const targets = me !== null && table ? swapTargets(table, me) : [];

  const playCard = (card: string, color?: Color, target?: number) => {
    const a: UnoAction = { type: "play", card, ...(color ? { color } : {}), ...(target !== undefined ? { target } : {}), ...(armed && hand.length === 2 ? { uno: true } : {}) };
    if (!ok(a)) return;
    send(a);
    setWild(null);
    setArmed(false);
  };
  const pick = (card: string) => {
    if (me === null || !table || !canPlayCard(table, me, card)) return;
    if (isWild(card)) setWild({ card, color: null });
    else playCard(card);
  };
  const chooseColor = (color: Color) => {
    if (!choosing) return;
    if (needsTarget(choosing.card)) return setWild({ card: choosing.card, color });
    if (choosing.card === null) send({ type: "color", color });
    else playCard(choosing.card, color);
  };
  const chooseTarget = (target: number) => {
    if (!choosing?.color) return;
    if (choosing.card === null) send({ type: "color", color: choosing.color, target });
    else playCard(choosing.card, choosing.color, target);
  };

  // ── The table log: notices and card flights ─────────────────────────────────────────────
  const lastSeq = view.history.at(-1)?.seq ?? 0;
  const [seqSeen, setSeqSeen] = useState(lastSeq);
  const [fresh, setFresh] = useState<UnoLogEntry[]>([]);
  if (lastSeq !== seqSeen) {
    setFresh(view.history.filter((e) => e.seq > seqSeen));
    setSeqSeen(lastSeq);
  }
  const notice: TableNotice | null = useMemo(() => {
    const pickOne = (kinds: UnoLogEntry["kind"][]) => [...fresh].reverse().find((e) => kinds.includes(e.kind));
    const e = pickOne(["round", "challenge", "catch", "swap", "shuffle", "penalty", "skip", "reverse", "uno", "color", "reshuffle"]);
    if (!e) return null;
    const id = `e${e.seq}`;
    const who = name(e.seat);
    switch (e.kind) {
      case "round":
        return { id, tone: "gold", icon: <Trophy size={15} />, text: t("gx.uno.roundWon", { name: who, n: view.lastRound?.round ?? view.round, pts: e.n ?? 0 }) };
      case "challenge":
        return e.success
          ? { id, tone: "win", icon: <ShieldAlert size={15} />, text: t("gx.uno.challengeWon", { name: name(e.target ?? 0) }) }
          : { id, tone: "warn", icon: <ShieldAlert size={15} />, text: t("gx.uno.challengeLost", { name: who }) };
      case "catch":
        return { id, tone: "warn", icon: <Hand size={15} />, text: t("gx.uno.caught", { name: who, target: name(e.target ?? 0) }) };
      case "swap":
        return { id, tone: "info", icon: <ArrowLeftRight size={15} />, text: t("gx.uno.swapped", { name: who, target: name(e.target ?? 0) }) };
      case "shuffle":
        return { id, tone: "info", icon: <Shuffle size={15} />, text: t("gx.uno.shuffled", { name: who }) };
      case "penalty":
        return { id, tone: "warn", icon: <Layers size={15} />, text: t("gx.uno.draws", { name: who, n: e.n ?? 0 }) };
      case "skip":
        return { id, tone: "info", icon: <Ban size={15} />, text: t("gx.uno.skipped", { name: who }) };
      case "reverse":
        return { id, tone: "info", icon: view.direction === 1 ? <RotateCw size={15} /> : <RotateCcw size={15} />, text: t("gx.uno.reversed") };
      case "uno":
        return { id, tone: "gold", icon: <Megaphone size={15} />, text: t("gx.uno.calledBy", { name: who }) };
      case "color":
        return { id, tone: "info", icon: <ColorSwatch color={e.color ?? null} size={13} />, text: t("gx.uno.colorChosen", { name: who, colour: colorName(e.color ?? null) }) };
      case "reshuffle":
        return { id, tone: "info", icon: <RefreshCcw size={15} />, text: t("gx.uno.reshuffled") };
      default:
        return null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fresh]);

  // The top card flies in from whoever played it (your own card from its place in the hand).
  const topRef = useRef<HTMLSpanElement>(null);
  const lastPlay = [...view.history].reverse().find((e) => e.kind === "play");
  const playKey = lastPlay ? `${lastPlay.seq}` : "";
  const flownKey = useRef(playKey);
  useLayoutEffect(() => {
    if (!lastPlay || flownKey.current === playKey) return;
    flownKey.current = playKey;
    flyIn(topRef.current, lastPlay.card ?? "", lastPlay.seat === me ? undefined : seatRect(boardRef.current, lastPlay.seat));
  }, [playKey, lastPlay, me]);

  // ── Sheets: round results, the end of the game, a challenged hand ───────────────────────
  type Sheet = "round" | "game" | "reveal" | null;
  const [sheet, setSheet] = useState<Sheet>(null);
  const roundNo = view.lastRound?.round ?? 0;
  const [roundSeen, setRoundSeen] = useState(roundNo);
  if (roundNo !== roundSeen) {
    setRoundSeen(roundNo);
    setSheet(over ? "game" : "round");
  }
  const reveal = view.challenge?.hand && me === view.challenge.challenger ? view.challenge : null;
  const revealSeq = reveal?.seq ?? 0;
  const [revealSeen, setRevealSeen] = useState(revealSeq);
  if (revealSeq !== revealSeen) {
    setRevealSeen(revealSeq);
    if (revealSeq) setSheet("reveal");
  }
  const closeSheet = useCallback(() => setSheet(null), []);

  // ── Seats ───────────────────────────────────────────────────────────────────────────────
  const team = (s: number) => (view.teams ? view.teams[s]! : null);
  const teamLabel = (k: number) => t("gx.uno.team", { team: k === 0 ? "A" : "B" });
  const seatFlags = (s: number) => {
    const flags: Array<{ key: string; tone: "warn" | "info" | "team"; text: string; icon?: ReactNode }> = [];
    if (view.eliminated[s]) flags.push({ key: "out", tone: "team", text: t("gx.uno.out") });
    if (team(s) !== null) flags.push({ key: "team", tone: "team", text: teamLabel(team(s)!) });
    if (view.unoCalled[s] && view.handCounts[s] === 1) flags.push({ key: "uno", tone: "info", text: t("gx.uno.call"), icon: <Megaphone size={11} /> });
    if (view.exposed === s) flags.push({ key: "exposed", tone: "warn", text: t("gx.uno.noCall"), icon: <ShieldAlert size={11} /> });
    if (view.pending?.victim === s) flags.push({ key: "hit", tone: "warn", text: "+4" });
    return flags;
  };
  const renderSeat = (s: number, layout: "row" | "column") => (
    <PlayerSeat
      seat={s}
      seats={seats}
      active={view.turn === s}
      deadline={deadline}
      dealer={view.dealer === s}
      you={s === mySeat}
      layout={layout}
      cards={s !== mySeat && !view.eliminated[s] ? (view.handCounts[s] ?? 0) : undefined}
      className="er-seat"
    >
      {seatFlags(s).map((f) => (
        <span key={f.key} className="pseat-flag" data-tone={f.tone} data-icon={f.icon ? "true" : undefined} title={f.text}>
          {f.icon} <span className="er-flag-text">{f.text}</span>
        </span>
      ))}
      <SeatNumber value={view.totals[s] ?? 0} label={t("gx.uno.pts")} tone={view.mode === "elimination" ? "bad" : "gold"} />
    </PlayerSeat>
  );
  const opponents = opponentsOrder(view.players, mySeat).filter((s) => s !== mySeat);

  // ── Centre: draw pile, discard pile with the active colour, direction of play ───────────
  const canDraw = ok({ type: "draw" });
  const centre = (
    <div className="er-centre" data-direction={view.direction === 1 ? "cw" : "ccw"}>
      <button
        type="button"
        className="er-deck"
        onClick={() => canDraw && send({ type: "draw" })}
        disabled={!canDraw}
        aria-label={t("gx.uno.drawTitle", { n: view.deckCount })}
        title={t("gx.uno.drawTitle", { n: view.deckCount })}
        data-live={canDraw ? "true" : "false"}
      >
        <span className="er-deck-stack">
          <UnoCard back size="pile" />
        </span>
        <span className="er-pile-count">
          <b>{view.deckCount}</b> {t("gx.uno.deck")}
        </span>
      </button>

      <div className="er-discard" data-color={view.color ?? "none"} aria-label={t("gx.uno.discardTitle", { card: cardName(view.top), colour: colorName(view.color) })} role="group">
        <svg className="er-orbit" viewBox="0 0 200 200" aria-hidden="true">
          <circle cx="100" cy="100" r="92" fill="none" strokeWidth="1.2" strokeDasharray="5 9" />
          <path d="M100 8 l9 -6 v12 z" className="er-orbit-head" />
          <path d="M100 192 l-9 6 v-12 z" className="er-orbit-head" />
        </svg>
        {view.discardCount > 1 && <span className="er-discard-under" aria-hidden="true" />}
        <span ref={topRef} key={view.top} className="er-top">
          <UnoCard card={view.top} size="trick" />
        </span>
        <span className="er-color-tag" data-color={view.color ?? "none"}>
          <ColorSwatch color={view.color} size={12} /> {colorName(view.color)}
        </span>
      </div>

      {over && view.summary && (
        <button type="button" className="pstage-wait er-over" data-tone="gold" onClick={() => setSheet("game")}>
          <Trophy size={16} />
          {view.summary.winningTeam !== null ? t("gx.uno.teamWins", { team: view.summary.winningTeam === 0 ? "A" : "B" }) : t("gx.uno.winsGame", { name: name(view.summary.winner ?? 0) })}
        </button>
      )}
    </div>
  );

  // ── Dock: hint and actions ──────────────────────────────────────────────────────────────
  const exposedOther = view.exposed !== null && view.exposed !== me && amActor ? view.exposed : null;
  const iAmExposed = me !== null && view.exposed === me;
  const showArm = myTurn && (view.phase === "play" || view.phase === "drawn") && hand.length === 2 && !choosing;
  const drawn = you?.drawn ?? null;
  const playable = (c: string) => me !== null && table !== null && canPlayCard(table, me, c);
  const anyPlayable = hand.some(playable);

  let hint: string | null = null;
  if (!over && me !== null && you && !view.eliminated[me]) {
    if (choosing) {
      if (choosing.color && needsTarget(choosing.card)) hint = t("gx.uno.chooseTarget");
      else if (choosing.card === null) hint = view.openingSwap ? t("gx.uno.hintOpeningSwap") : t("gx.uno.hintOpening");
      else hint = t("gx.uno.chooseColorFor", { card: cardName(choosing.card) });
    } else if (iAmExposed) hint = t("gx.uno.hintExposed");
    else if (exposedOther !== null) hint = t("gx.uno.hintCatch", { name: name(exposedOther) });
    else if (myTurn && view.phase === "respond" && view.pending) hint = t("gx.uno.hintRespond", { name: name(view.pending.by), colour: colorName(view.pending.prevColor) });
    else if (myTurn && view.phase === "drawn" && drawn) hint = t("gx.uno.hintDrawn", { card: cardName(drawn) });
    else if (myTurn && view.phase === "play") hint = showArm && !armed ? t("gx.uno.hintTwoCards") : anyPlayable ? t("gx.uno.hintPlay", { colour: colorName(view.color) }) : t("gx.uno.hintNoPlay");
  }

  const colorButtons = choosing && !(choosing.color && needsTarget(choosing.card)) && (
    <>
      {COLORS.map((c) => (
        <button key={c} type="button" className="btn-secondary btn-lg er-color-btn" data-color={c} onClick={() => chooseColor(c)}>
          <ColorSwatch color={c} size={18} /> {colorName(c)}
        </button>
      ))}
    </>
  );
  const targetButtons = choosing?.color && needsTarget(choosing.card) && (
    <>
      {targets.map((s) => (
        <button key={s} type="button" className="btn-secondary btn-lg" onClick={() => chooseTarget(s)}>
          <ArrowLeftRight size={15} /> {name(s)} · {view.handCounts[s]}
        </button>
      ))}
    </>
  );

  const actions = (
    <>
      {colorButtons}
      {targetButtons}
      {choosing && choosing.card !== null && (
        <button type="button" className="btn-secondary btn-lg px-3" aria-label={t("gx.uno.cancel")} onClick={() => setWild(null)}>
          <X size={15} />
        </button>
      )}
      {!choosing && iAmExposed && (
        <button type="button" className="btn-gold btn-lg px-6 er-call" data-pulse="true" onClick={() => send({ type: "uno" })}>
          <Megaphone size={16} /> {t("gx.uno.call")}
        </button>
      )}
      {!choosing && exposedOther !== null && (
        <button type="button" className="btn-danger btn-lg px-5" onClick={() => send({ type: "catch", seat: exposedOther })}>
          <Hand size={16} /> {t("gx.uno.catch", { name: name(exposedOther) })}
        </button>
      )}
      {!choosing && showArm && (
        <button type="button" className={armed ? "btn-gold btn-lg px-5 er-call" : "btn-secondary btn-lg px-5 er-call"} aria-pressed={armed} onClick={() => setArmed((v) => !v)}>
          <Megaphone size={16} /> {armed ? t("gx.uno.armed") : t("gx.uno.call")}
        </button>
      )}
      {!choosing && myTurn && view.phase === "respond" && (
        <>
          <button type="button" className="btn-gold btn-lg px-5" onClick={() => send({ type: "challenge" })}>
            <ShieldAlert size={16} /> {t("gx.uno.challenge")}
          </button>
          <button type="button" className="btn-secondary btn-lg px-5" onClick={() => send({ type: "accept" })}>
            <Layers size={15} /> {t("gx.uno.accept")}
          </button>
        </>
      )}
      {!choosing && myTurn && view.phase === "drawn" && drawn && (
        <>
          <button type="button" className="btn-gold btn-lg px-5" onClick={() => pick(drawn)}>
            <Sparkles size={15} /> {t("gx.uno.playIt")}
          </button>
          <button type="button" className="btn-secondary btn-lg px-5" onClick={() => send({ type: "keep" })}>
            {t("gx.uno.keep")}
          </button>
        </>
      )}
      {!choosing && canDraw && (
        <button type="button" className={anyPlayable ? "btn-secondary btn-lg px-5" : "btn-primary btn-lg px-5"} onClick={() => send({ type: "draw" })}>
          <Layers size={15} /> {t("gx.uno.draw")}
        </button>
      )}
    </>
  );
  const hasActions = Boolean(choosing || iAmExposed || exposedOther !== null || showArm || (myTurn && (view.phase === "respond" || view.phase === "drawn")) || canDraw);

  // ── Sheet contents ──────────────────────────────────────────────────────────────────────
  const lr = view.lastRound;
  const roundTable = lr && (
    <div className="er-summary">
      <table>
        <thead>
          <tr>
            <th>{t("gx.uno.player")}</th>
            <th>{t("gx.uno.cardsLeft")}</th>
            <th className="num">{t("gx.uno.handPoints")}</th>
            <th className="num">{t("gx.uno.gained")}</th>
            <th className="num">{t("gx.uno.total")}</th>
          </tr>
        </thead>
        <tbody>
          {lr.hands.map((h, s) => (
            <tr key={s} data-winner={lr.winner === s ? "true" : undefined} data-you={s === mySeat ? "true" : undefined} data-out={lr.eliminated.includes(s) ? "true" : undefined}>
              <td>
                <span className="er-summary-name">
                  {lr.winner === s && <Trophy size={13} />}
                  {name(s)}
                  {team(s) !== null && <em>{teamLabel(team(s)!)}</em>}
                  {lr.eliminated.includes(s) && <em data-tone="bad">{t("gx.uno.knockedOut")}</em>}
                </span>
              </td>
              <td>
                <span className="er-summary-cards">
                  {h.length === 0 ? "—" : h.map((c) => <span key={c} className="er-mini" title={cardName(c)}><UnoFace card={c} /></span>)}
                </span>
              </td>
              <td className="num">{lr.handPoints[s]}</td>
              <td className="num">{lr.gained[s] ? `+${lr.gained[s]}` : "0"}</td>
              <td className="num">
                <b>{lr.totals[s]}</b>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="er-summary-note">{view.mode === "elimination" ? t("gx.uno.eliminationNote", { n: view.target }) : t("gx.uno.targetNote", { n: view.target })}</p>
    </div>
  );
  const finalTable = view.summary && (
    <div className="er-summary">
      <table>
        <thead>
          <tr>
            <th className="num">#</th>
            <th>{t("gx.uno.player")}</th>
            <th className="num">{t("gx.uno.total")}</th>
          </tr>
        </thead>
        <tbody>
          {view.summary.placements
            .map((p, s) => ({ p, s }))
            .sort((a, b) => a.p - b.p || a.s - b.s)
            .map(({ p, s }) => (
              <tr key={s} data-winner={p === 1 ? "true" : undefined} data-you={s === mySeat ? "true" : undefined}>
                <td className="num">{p}</td>
                <td>
                  <span className="er-summary-name">
                    {p === 1 && <Trophy size={13} />}
                    {name(s)}
                    {team(s) !== null && <em>{teamLabel(team(s)!)}</em>}
                  </span>
                </td>
                <td className="num">
                  <b>{view.summary!.totals[s]}</b>
                </td>
              </tr>
            ))}
        </tbody>
      </table>
      {roundTable && (
        <details className="er-summary-last">
          <summary>{t("gx.uno.lastRound", { n: lr?.round ?? 0 })}</summary>
          {roundTable}
        </details>
      )}
    </div>
  );
  const revealPanel = reveal && (
    <div className="er-reveal">
      <p className="er-summary-note" data-tone={reveal.success ? "good" : "bad"}>
        {reveal.success ? t("gx.uno.revealIllegal", { name: name(reveal.challenged), colour: colorName(reveal.prevColor) }) : t("gx.uno.revealLegal", { name: name(reveal.challenged), colour: colorName(reveal.prevColor) })}
      </p>
      <div className="er-reveal-cards">
        {reveal.hand!.map((c) => (
          <UnoCard key={c} card={c} size="pile" />
        ))}
      </div>
    </div>
  );

  const two = view.players === 2;
  const modeLabel = t(`gx.uno.values.${view.mode}`);

  return (
    <div ref={boardRef} className="pboard" data-game="uno" data-players={view.players}>
      <GameHud
        toAct={view.turn}
        mySeat={mySeat}
        seats={seats}
        chips={
          <>
            <span className="phud-chip" data-tone="gold" title={t("gx.uno.colour")}>
              <span className="phud-chip-label">{t("gx.uno.colour")}</span>
              <ColorSwatch color={view.color} size={16} />
              <b>{colorName(view.color)}</b>
            </span>
            <span className="phud-chip" title={view.direction === 1 ? t("gx.uno.clockwise") : t("gx.uno.counterclockwise")}>
              {view.direction === 1 ? <RotateCw size={15} aria-hidden="true" /> : <RotateCcw size={15} aria-hidden="true" />}
              <span className="sr-only">{view.direction === 1 ? t("gx.uno.clockwise") : t("gx.uno.counterclockwise")}</span>
            </span>
            <HudFact label={t("gx.uno.round")} value={view.round} optional />
            <HudFact value={t("gx.uno.to", { n: view.target })} optional />
          </>
        }
        actions={
          lr ? (
            <button type="button" className="phud-btn" onClick={() => setSheet(over ? "game" : "round")} aria-label={t("gx.uno.scores")} title={t("gx.uno.scores")}>
              <Eye size={15} /> <span>{t("gx.uno.scores")}</span>
            </button>
          ) : undefined
        }
      />

      <GameTable shape={two ? "duel" : "oval"} felt="sapphire" label={t("games.uno.name")} className="er-table" overlay={<GameNotification notice={notice} />}>
        <div className="er-layout">
          <div className="er-opps" data-count={opponents.length}>
            {opponents.map((s) => (
              <div key={s} className="er-opp" data-out={view.eliminated[s] ? "true" : "false"} data-team={team(s) ?? undefined}>
                {renderSeat(s, "row")}
              </div>
            ))}
          </div>
          {centre}
          {mySeat !== null && (
            <div className="er-me" data-team={team(mySeat) ?? undefined}>
              {renderSeat(mySeat, "row")}
            </div>
          )}
        </div>
      </GameTable>

      {mySeat !== null && you && (
        <div className="pdock er-dock">
          {(hint || hasActions) && !over && (
            <div className="pactions er-actions" role="group" aria-label={hint ?? t("gx.uno.actions")}>
              {hint && <span className="pactions-hint">{hint}</span>}
              {actions}
            </div>
          )}
          {view.eliminated[mySeat] && !over && <p className="pstage-wait er-out-note">{t("gx.uno.youAreOut")}</p>}
          <div className="er-hand">
            <PlayerHand
              label={t("game.yourHand")}
              mode="play"
              dealKey={view.round}
              active={myTurn && !over && !choosing}
              onPick={pick}
              face={(c) => <UnoFace card={c} />}
              labelOf={cardName}
              cards={hand.map((c) => ({ card: c, playable: playable(c), selected: choosing?.card === c }))}
            />
          </div>
        </div>
      )}

      <ActionSheet open={sheet === "round" && lr !== null} onClose={closeSheet} title={t("gx.uno.roundTitle", { n: lr?.round ?? 0 })} subtitle={lr ? t("gx.uno.roundWinner", { name: name(lr.winner) }) : undefined}>
        {roundTable}
      </ActionSheet>
      <ActionSheet open={sheet === "game" && view.summary !== null} onClose={closeSheet} title={t("gx.uno.gameTitle")} subtitle={modeLabel}>
        {finalTable}
      </ActionSheet>
      <ActionSheet open={sheet === "reveal" && reveal !== null} onClose={closeSheet} title={t("gx.uno.revealTitle", { name: name(reveal?.challenged ?? 0) })}>
        {revealPanel}
      </ActionSheet>
    </div>
  );
}

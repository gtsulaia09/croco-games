import { useEffect, useMemo, useState } from "react";
import { Check, Dices, RotateCcw, ThumbsDown, ThumbsUp, Undo2 } from "lucide-react";
import { BAR, OFF, countAt, legalSteps, playStep, shortRulesFor, type ShortMove, type ShortView, type Turn } from "@croco/game-engine/games/backgammon";
import { useT } from "../i18n";
import { useSeatName, type BoardProps } from "./common";
import { HudFact } from "./ui/GameHud";
import type { TableNotice } from "./ui/GameNotification";
import { NardiShell } from "./nardi/NardiShell";
import { NardiSurface, type NardiSnapshot, type Side } from "./nardi/NardiSurface";

/**
 * Board of the two short rule sets with hitting (International Backgammon, Georgian Nardi).
 * Shown from my side: my points 24 → 13 along the top (left → right), 12 → 1 along the bottom,
 * my home board bottom right; the opponent moves the other way to the top-right home board.
 * Legal moves come from the engine's own move generator (the server validates everything again).
 */

type StagedMove = ShortMove & { die: number };

/** How far along its way a place is: I move 24 → 1 and bear off, the opponent 1 → 24. */
const progress = (side: Side, place: number) => (place === BAR ? 0 : place === OFF ? 25 : side === "me" ? 25 - place : place);

export default function ShortBackgammonBoard({ view, mySeat, seats, deadline, onAction }: BoardProps<ShortView>) {
  const t = useT();
  const name = useSeatName(seats);
  const me = mySeat ?? 0;
  const opp = 1 - me;
  const rules = shortRulesFor(view.variant);
  const staging = view.turnCompletion === "removeDice";
  const myMove = view.phase === "move" && view.toAct !== null && view.toAct === mySeat;
  const [staged, setStaged] = useState<StagedMove[]>([]);
  const [from, setFrom] = useState<number | null>(null);
  const [sent, setSent] = useState(false);
  const turnKey = `${view.game}:${view.toAct}:${view.phase}:${view.dice.join(",")}:${view.turnMoves.length}`;
  useEffect(() => {
    setStaged([]);
    setFrom(null);
    setSent(false);
  }, [turnKey]);

  // The turn as the server holds it, plus the moves staged locally (International only).
  const current = useMemo(() => {
    let turn: Turn = { pos: { points: [...view.points], bar: [...view.bar] as [number, number], off: [...view.off] as [number, number] }, player: me, dice: [...view.dice], hits: [...view.hits] };
    for (const m of staged) {
      const r = playStep(turn, rules, m);
      if (!r.ok) break;
      turn = r.step.turn;
    }
    return turn;
  }, [view.points, view.bar, view.off, view.dice, view.hits, staged, me, rules]);
  const steps = useMemo(() => (myMove && !sent ? legalSteps(current, rules).map((s) => s.move) : []), [myMove, sent, current, rules]);
  const pos = current.pos;
  const complete = staging && myMove && staged.length > 0 && steps.length === 0;
  const sources = new Set(steps.map((m) => m.from));
  const targets = steps.filter((m) => m.from === from);
  const targetSet = new Set(targets.map((m) => m.to));
  const stonesAt = (rel: number) => countAt(pos, me, rel);

  function choose(to: number) {
    const m = targets.find((x) => x.to === to);
    if (!m || from === null) return;
    setFrom(null);
    if (staging) setStaged((s) => [...s, m]);
    else {
      setSent(true);
      onAction({ type: "step", move: { from: m.from, to: m.to, die: m.die } });
    }
  }

  function clickPoint(rel: number) {
    if (!myMove) return;
    if (from !== null && targetSet.has(rel)) return choose(rel);
    if (from === rel) return setFrom(null);
    setFrom(sources.has(rel) ? rel : null);
  }

  // Dice: the rolled pair; dice already played (committed or staged) are faded.
  const remaining = [...current.dice];
  const isDouble = view.roll.length === 2 && view.roll[0] === view.roll[1];
  const shownDice = view.roll.map((d) => {
    if (isDouble) return { value: d, used: remaining.length === 0 };
    const i = remaining.indexOf(d);
    if (i < 0) return { value: d, used: true };
    remaining.splice(i, 1);
    return { value: d, used: false };
  });
  const blocked = new Set<number>();
  if (from !== null && from !== BAR) {
    for (const d of new Set(current.dice)) {
      const to = from - d;
      if (to >= 1 && stonesAt(to) <= -2) blocked.add(to);
    }
  } else if (from === BAR) {
    for (const d of new Set(current.dice)) if (stonesAt(BAR - d) <= -2) blocked.add(BAR - d);
  }
  const hittable = new Set(targets.filter((m) => m.to !== OFF && stonesAt(m.to) === -1).map((m) => m.to));

  const cube = view.cube;
  const responder = view.phase === "cube" ? view.responder : null;
  const active = view.phase === "over" ? null : (responder ?? view.toAct);
  const lastGame = view.lastGame;
  const lastPassed = view.lastMove && view.lastMove.moves.length === 0 && view.lastMove.player !== view.toAct;
  const side = (seat: number): Side => (seat === me ? "me" : "opp");
  // Before the next roll the last player's dice stay where they were thrown, faded.
  const lastDice = view.roll.length === 0 && view.lastMove && view.lastMove.dice.length > 0 ? view.lastMove : null;

  const snap: NardiSnapshot = {
    points: Array.from({ length: 24 }, (_, i) => stonesAt(i + 1)),
    bar: [pos.bar[me]!, pos.bar[opp]!],
    off: [pos.off[me]!, pos.off[opp]!],
  };

  const justWon = lastGame && (view.phase === "over" || (lastGame.game === view.game - 1 && !view.lastMove && view.turnMoves.length === 0));
  const notice: TableNotice | null = justWon
    ? {
        id: `won:${lastGame.game}`,
        tone: "gold",
        text: view.phase === "over" ? t("gx.backgammon.matchWon", { name: name(lastGame.winner) }) : t("gx.backgammon.gameWon", { kind: t(`gx.backgammon.result.${lastGame.kind}`), name: name(lastGame.winner), n: lastGame.points }),
      }
    : lastPassed
      ? { id: `pass:${view.game}:${view.lastMove!.player}:${view.lastMove!.dice.join(",")}:${view.toAct}`, tone: "warn", text: t("gx.backgammon.noMoves", { name: name(view.lastMove!.player) }) }
      : null;

  const canAct = mySeat !== null && view.phase !== "over";
  const preroll = canAct && view.phase === "preroll" && view.toAct === mySeat;
  const dock = preroll
    ? {
        left:
          view.you?.canDouble && cube.next !== null ? (
            <button type="button" className="nd-btn" data-tone="ghost" onClick={() => onAction({ type: "double" })} title={t("gx.backgammon.double", { n: cube.next })}>
              ×{cube.next}
            </button>
          ) : undefined,
        centre: (
          <button type="button" className="nd-btn" data-size="lg" onClick={() => onAction({ type: "roll" })}>
            <Dices size={18} aria-hidden="true" /> {t("backgammon.roll")}
          </button>
        ),
      }
    : myMove && staging
      ? {
          left: (
            <>
              {staged.length > 1 && (
                <button type="button" className="nd-btn" data-tone="ghost" aria-label={t("gx.backgammon.reset")} title={t("gx.backgammon.reset")} onClick={() => (setStaged([]), setFrom(null))}>
                  <RotateCcw size={16} aria-hidden="true" />
                </button>
              )}
              {staged.length > 0 && (
                <button type="button" className="nd-btn" data-tone="ghost" aria-label={t("gx.backgammon.stepBack")} title={t("gx.backgammon.stepBack")} onClick={() => (setStaged((s) => s.slice(0, -1)), setFrom(null))}>
                  <Undo2 size={16} aria-hidden="true" />
                </button>
              )}
            </>
          ),
          right: complete ? (
            <button
              type="button"
              className="nd-btn"
              data-tone="go"
              data-size="lg"
              aria-label={t("gx.backgammon.removeDice")}
              title={t("gx.backgammon.removeDice")}
              onClick={() => {
                onAction({ type: "move", moves: staged.map((m) => ({ from: m.from, to: m.to, die: m.die })) });
                setSent(true);
              }}
            >
              <Check size={20} aria-hidden="true" />
            </button>
          ) : undefined,
        }
      : undefined;

  const offer = view.phase === "cube" && cube.offer ? cube.offer : null;
  const overlay =
    offer && canAct && responder === mySeat ? (
      <div className="nd-offer" role="dialog" aria-label={t("gx.backgammon.offer", { name: name(offer.from), n: offer.value })}>
        <span className="nd-offer-title">{t("gx.backgammon.offer", { name: name(offer.from), n: offer.value })}</span>
        <div className="nd-offer-actions">
          <button type="button" className="nd-btn" data-tone="ghost" onClick={() => onAction({ type: "drop" })}>
            <ThumbsDown size={16} aria-hidden="true" /> {t("gx.backgammon.drop")}
          </button>
          <button type="button" className="nd-btn" data-tone="go" onClick={() => onAction({ type: "take" })}>
            <ThumbsUp size={16} aria-hidden="true" /> {t("gx.backgammon.take")}
          </button>
        </div>
      </div>
    ) : offer && canAct && offer.from === mySeat ? (
      <div className="nd-offer" aria-live="polite">
        <span className="nd-offer-title">{t("gx.backgammon.waitAnswer", { n: offer.value })}</span>
      </div>
    ) : undefined;

  return (
    <NardiShell
      seats={seats}
      mySeat={mySeat}
      me={me}
      opp={opp}
      active={active}
      deadline={deadline}
      pips={view.pips}
      score={view.scores}
      matchLength={view.matchLength}
      notice={notice}
      chips={cube.crawford ? <HudFact tone="danger" value={t("gx.backgammon.crawford")} /> : undefined}
    >
      <NardiSurface
        snap={snap}
        epoch={`${view.variant}:${view.game}`}
        progress={progress}
        sources={sources}
        targets={new Set(targets.map((m) => m.to))}
        selected={from}
        hittable={hittable}
        blocked={blocked}
        showBar
        onPlace={(place) => clickPoint(place)}
        dice={lastDice ? lastDice.dice.slice(0, 2).map((value) => ({ value, used: true })) : shownDice}
        diceSide={view.roll.length > 0 && view.toAct !== null ? side(view.toAct) : lastDice ? side(lastDice.player) : null}
        diceKey={view.roll.length > 0 ? `${view.game}:${view.toAct}:${view.roll.join(",")}` : lastDice ? `${view.game}:${lastDice.player}:${lastDice.dice.join(",")}` : "none"}
        diceLeft={isDouble && current.dice.length > 0 ? current.dice.length : null}
        cube={cube.enabled ? { value: offer ? offer.value : cube.value, at: cube.owner === null ? "centre" : side(cube.owner), offered: offer !== null } : null}
        dock={dock}
        overlay={overlay}
        winner={justWon ? side(lastGame.winner) : null}
        label={t(`gx.backgammon.values.${view.variant}`)}
        pointLabel={(rel, hit) => `${t("backgammon.point")} ${rel}${hit ? ` · ${t("gx.backgammon.hit")}` : ""}`}
        barLabel={(n) => `${t("gx.backgammon.bar")}: ${n}`}
        offLabel={t("gx.backgammon.bearOff")}
      />
    </NardiShell>
  );
}

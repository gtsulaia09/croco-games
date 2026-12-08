import { useEffect, useMemo, useState } from "react";
import { Check, Dices, RotateCcw, Undo2 } from "lucide-react";
import type { LongNardiView, Move } from "@croco/game-engine/games/backgammon";
import { useT } from "../i18n";
import { useSeatName, type BoardProps } from "./common";
import type { TableNotice } from "./ui/GameNotification";
import { NardiShell } from "./nardi/NardiShell";
import { NardiSurface, PLACE_OFF, type NardiSnapshot, type Side } from "./nardi/NardiSurface";

/** Long Nardi board (variant "long"). Long nardi coordinates: each player counts 24 (head) → 1; heads are diagonally opposite. */
const absIndex = (player: number, rel: number) => (player === 0 ? rel - 1 : (rel + 11) % 24);
const HEAD = 24;

/** The opponent's own point number for one of my points (inverse of absIndex). */
const oppRel = (me: number, rel: number) => {
  const a = absIndex(me, rel);
  const opp = 1 - me;
  return opp === 0 ? a + 1 : ((a - 11 + 24) % 24) || 24;
};

export default function LongNardiBoard({ view, mySeat, seats, deadline, onAction }: BoardProps<LongNardiView>) {
  const t = useT();
  const name = useSeatName(seats);
  const me = mySeat ?? 0;
  const opp = 1 - me;
  const myTurn = view.toAct !== null && view.toAct === mySeat;
  const sequences = useMemo(() => view.you?.sequences ?? [], [view.you?.sequences]);
  const [partial, setPartial] = useState<Move[]>([]);
  const [from, setFrom] = useState<number | null>(null);
  const turnKey = `${view.game}:${view.toAct}:${view.dice.join(",")}:${view.phase}`;
  useEffect(() => {
    setPartial([]);
    setFrom(null);
  }, [turnKey]);

  const preview = useMemo(() => {
    const points = [...view.points];
    const off = [...view.off];
    const sign = me === 0 ? 1 : -1;
    for (const m of partial) {
      points[absIndex(me, m.from)]! -= sign;
      if (m.to === 0) off[me]! += 1;
      else points[absIndex(me, m.to)]! += sign;
    }
    return { points, off };
  }, [view.points, view.off, partial, me]);

  const ownSign = me === 0 ? 1 : -1;
  const stonesAt = (rel: number) => preview.points[absIndex(me, rel)]!;

  // Order-independent matching: the moves made so far must all appear in a legal sequence.
  const remaining = sequences
    .map((seq) => {
      const rest = [...seq];
      for (const m of partial) {
        const i = rest.findIndex((x) => x.from === m.from && x.to === m.to);
        if (i < 0) return null;
        rest.splice(i, 1);
      }
      return rest;
    })
    .filter((r): r is Move[] => r !== null);
  const nextMoves = remaining.flat().filter((m) => stonesAt(m.from) * ownSign > 0 && (m.to === 0 || stonesAt(m.to) * ownSign >= 0));
  const required = sequences[0]?.length ?? 0;
  const complete = partial.length === required && remaining.some((r) => r.length === 0);
  const sources = new Set(nextMoves.map((m) => m.from));
  const targets = new Set(nextMoves.filter((m) => m.from === from).map((m) => m.to));

  function clickPoint(rel: number) {
    if (!myTurn || view.phase !== "move") return;
    if (from !== null && targets.has(rel)) {
      setPartial((p) => [...p, { from, to: rel }]);
      setFrom(null);
      return;
    }
    if (from === rel) {
      setFrom(null);
      return;
    }
    setFrom(sources.has(rel) ? rel : null);
  }

  // Dice played by the moves made so far fade (a bear-off may use a bigger die).
  const unused = [...view.dice];
  for (const m of partial) {
    const dist = m.to === 0 ? m.from : m.from - m.to;
    let i = unused.indexOf(dist);
    if (i < 0 && m.to === 0) i = unused.findIndex((d) => d > dist);
    if (i >= 0) unused.splice(i, 1);
  }
  const shownDice =
    view.dice.length === 4
      ? [view.dice[0]!, view.dice[0]!].map((value) => ({ value, used: unused.length === 0 }))
      : view.dice.map((value) => {
          const i = unused.indexOf(value);
          if (i >= 0) unused.splice(i, 1);
          return { value, used: i < 0 };
        });
  // The opponent's head sits on my point 12.
  const oppHeadRel = 12;
  const side = (seat: number): Side => (seat === me ? "me" : "opp");
  const lastDice = view.dice.length === 0 && view.lastMove && view.lastMove.dice.length > 0 ? view.lastMove : null;
  const progress = (s: Side, place: number) => (place === PLACE_OFF ? 25 : s === "me" ? 25 - place : 25 - oppRel(me, place));

  const snap: NardiSnapshot = {
    points: Array.from({ length: 24 }, (_, i) => stonesAt(i + 1) * ownSign),
    bar: [0, 0],
    off: [preview.off[me]!, preview.off[opp]!],
  };

  const lastGame = view.lastGame;
  const justWon = lastGame && (view.phase === "over" || (lastGame.game === view.game - 1 && !view.lastMove));
  const notice: TableNotice | null = justWon
    ? {
        id: `won:${lastGame.game}`,
        tone: "gold",
        text: `${lastGame.kind === "mars" ? `${t("backgammon.mars")} ` : ""}${t("backgammon.gameWon", { name: name(lastGame.winner), n: lastGame.points })}`,
      }
    : null;

  const dock =
    myTurn && view.phase === "preroll"
      ? {
          centre: (
            <button type="button" className="nd-btn" data-size="lg" onClick={() => onAction({ type: "roll" })}>
              <Dices size={18} aria-hidden="true" /> {t("backgammon.roll")}
            </button>
          ),
        }
      : myTurn && view.phase === "move"
        ? {
            left: (
              <>
                {partial.length > 1 && (
                  <button type="button" className="nd-btn" data-tone="ghost" aria-label={t("backgammon.undo")} title={t("backgammon.undo")} onClick={() => (setPartial([]), setFrom(null))}>
                    <RotateCcw size={16} aria-hidden="true" />
                  </button>
                )}
                {partial.length > 0 && (
                  <button type="button" className="nd-btn" data-tone="ghost" aria-label={t("backgammon.stepBack")} title={t("backgammon.stepBack")} onClick={() => (setPartial((p) => p.slice(0, -1)), setFrom(null))}>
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
                aria-label={t("backgammon.confirm")}
                title={t("backgammon.confirm")}
                onClick={() => {
                  onAction({ type: "move", moves: partial });
                  setPartial([]);
                  setFrom(null);
                }}
              >
                <Check size={20} aria-hidden="true" />
              </button>
            ) : undefined,
          }
        : undefined;

  return (
    <NardiShell
      seats={seats}
      mySeat={mySeat}
      me={me}
      opp={opp}
      active={view.phase === "over" ? null : view.toAct}
      deadline={deadline}
      pips={view.pips}
      score={view.scores}
      matchLength={view.matchLength}
      notice={notice}
    >
      <NardiSurface
        snap={snap}
        epoch={`long:${view.game}`}
        progress={progress}
        sources={myTurn ? sources : new Set()}
        targets={targets}
        selected={from}
        heads={[HEAD, oppHeadRel]}
        showBar={false}
        onPlace={clickPoint}
        dice={view.dice.length === 0 && lastDice ? lastDice.dice.slice(0, 2).map((value) => ({ value, used: true })) : shownDice}
        diceSide={view.dice.length > 0 && view.toAct !== null ? side(view.toAct) : lastDice ? side(lastDice.player) : null}
        diceKey={view.dice.length > 0 ? `${view.game}:${view.toAct}:${view.dice.join(",")}` : lastDice ? `${view.game}:${lastDice.player}:${lastDice.dice.join(",")}` : "none"}
        diceLeft={view.dice.length === 4 && myTurn ? Math.max(0, 4 - partial.length) : view.dice.length === 4 ? 4 : null}
        dock={dock}
        winner={justWon ? side(lastGame.winner) : null}
        label={t("gx.backgammon.values.long")}
        pointLabel={(rel) => `${t("backgammon.point")} ${rel}${rel === HEAD || rel === oppHeadRel ? ` · ${t("backgammon.head")}` : ""}`}
        barLabel={() => ""}
        offLabel={t("backgammon.off")}
      />
    </NardiShell>
  );
}

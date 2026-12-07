import { useEffect, useMemo, useState } from "react";
import { Check, Dices, RotateCcw, ThumbsDown, ThumbsUp, Undo2 } from "lucide-react";
import { BAR, OFF, countAt, legalSteps, maxDiceToPlay, playStep, shortRulesFor, type ShortMove, type ShortView, type Turn } from "@croco/game-engine/games/backgammon";
import { useT } from "../i18n";
import { HudChip, SeatStat, SeatTag, TurnBar, useSeatName, type BoardProps } from "./common";
import { BackgammonDefs, Die } from "./backgammonLong";

/**
 * Board of the two short rule sets with hitting (International Backgammon, Georgian Nardi).
 * Shown from my side: my points 24 → 13 along the top (left → right), 12 → 1 along the bottom,
 * my home board bottom right; the opponent moves the other way to the top-right home board.
 * Legal moves come from the engine's own move generator (the server validates everything again).
 */

const W = 700;
const H = 440;
const FR = 16;
const BARW = 48;
const MIDF = 10;
const TRAY = 40;
const PW = (W - FR * 2 - MIDF - TRAY - BARW) / 12;
const X0 = FR;
const BAR_X = X0 + 6 * PW;
const RIGHT_END = BAR_X + BARW + 6 * PW;
const TRAY_X = RIGHT_END + MIDF;
const FIELD_H = H - FR * 2;
const HALF = FIELD_H / 2;
const PL = 172;
const R = PW / 2 - 2.6;

type StagedMove = ShortMove & { die: number };

function Checker({ cx, cy, mine, ring }: { cx: number; cy: number; mine: boolean; ring?: "source" | "selected" | "hit" }) {
  return (
    <g className="bg-land">
      <circle cx={cx + 1.2} cy={cy + 2.4} r={R} fill="rgba(0,0,0,0.4)" />
      <circle cx={cx} cy={cy} r={R} fill={mine ? "url(#chk-ivory)" : "url(#chk-ebony)"} stroke={mine ? "#a8987a" : "#050404"} strokeWidth={1} />
      <circle cx={cx} cy={cy} r={R * 0.78} fill="none" stroke={mine ? "rgba(120,100,70,0.45)" : "rgba(255,255,255,0.14)"} strokeWidth={1.2} />
      <circle cx={cx} cy={cy} r={R * 0.5} fill="none" stroke={mine ? "rgba(120,100,70,0.35)" : "rgba(255,255,255,0.1)"} strokeWidth={1} />
      {ring === "source" && (
        <>
          <circle cx={cx} cy={cy} r={R + 3.5} fill="none" stroke="rgba(79,202,148,0.35)" strokeWidth={5} />
          <circle cx={cx} cy={cy} r={R + 1} fill="none" stroke="#4fca94" strokeWidth={2.6} />
        </>
      )}
      {ring === "selected" && <circle cx={cx} cy={cy} r={R + 1.2} fill="none" stroke="#f2b544" strokeWidth={3.4} />}
      {ring === "hit" && <circle cx={cx} cy={cy} r={R + 1.5} fill="none" stroke="#ff5c63" strokeWidth={3} strokeDasharray="5 3" />}
    </g>
  );
}

function Cube({ value, x, y, faded }: { value: number; x: number; y: number; faded?: boolean }) {
  return (
    <g transform={`translate(${x} ${y})`} opacity={faded ? 0.55 : 1} aria-hidden="true">
      <rect x={2} y={3} width={36} height={36} rx={6} fill="rgba(0,0,0,0.45)" />
      <rect width={36} height={36} rx={6} fill="url(#bg-ivory)" stroke="#7d5a14" strokeWidth={1.6} />
      <text x={18} y={25} textAnchor="middle" fontSize={value >= 10 ? 15 : 19} fontWeight={900} fill="#1a1715">
        {value}
      </text>
    </g>
  );
}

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

  const pointX = (rel: number) => {
    const top = rel >= 13;
    const k = top ? rel - 13 : 12 - rel;
    return { x: X0 + k * PW + (k >= 6 ? BARW : 0), top };
  };
  const stackY = (top: boolean, k: number, count: number) => {
    const step = count >= 5 ? (HALF - R * 2 - 6) / 4 : R * 2;
    return top ? FR + R + 1.5 + k * step : H - FR - R - 1.5 - k * step;
  };

  // Dice: the rolled pair; dice already played (committed or staged) are faded.
  const remaining = [...current.dice];
  const isDouble = view.roll.length === 2 && view.roll[0] === view.roll[1];
  const shownDice = view.roll.map((d) => {
    if (isDouble) return { d, used: remaining.length === 0 };
    const i = remaining.indexOf(d);
    if (i < 0) return { d, used: true };
    remaining.splice(i, 1);
    return { d, used: false };
  });
  const diceCx = BAR_X + BARW + 3 * PW;
  const blocked = new Set<number>();
  if (from !== null && from !== BAR) {
    for (const d of new Set(current.dice)) {
      const to = from - d;
      if (to >= 1 && stonesAt(to) <= -2) blocked.add(to);
    }
  } else if (from === BAR) {
    for (const d of new Set(current.dice)) if (stonesAt(BAR - d) <= -2) blocked.add(BAR - d);
  }

  const cube = view.cube;
  const cubeLabel = cube.owner === null ? "gx.backgammon.cubeCentre" : cube.owner === me ? "gx.backgammon.cubeMine" : "gx.backgammon.cubeTheirs";
  const cubeY = cube.owner === null ? H / 2 - 18 : cube.owner === me ? H - FR - 44 : FR + 8;
  const cubeX = BAR_X + BARW / 2 - 18;
  const responder = view.phase === "cube" ? view.responder : null;
  const active = responder ?? view.toAct;
  const lastGame = view.lastGame;
  const resultKind = lastGame ? t(`gx.backgammon.result.${lastGame.kind}`) : "";
  const showOpening = view.openingRoll && view.turnMoves.length === 0 && !view.lastMove && view.phase === "move";
  const lastPassed = view.lastMove && view.lastMove.moves.length === 0 && view.lastMove.player !== view.toAct;
  const barY = (player: number, k: number) => (player === me ? H / 2 + 26 + R + k * (R * 1.5) : H / 2 - 26 - R - k * (R * 1.5));

  const renderBar = (player: number) => {
    const n = pos.bar[player]!;
    if (n === 0) return null;
    const mine = player === me;
    const isSource = mine && sources.has(BAR);
    const cx = BAR_X + BARW / 2;
    return (
      <g
        key={`bar${player}`}
        onClick={mine ? () => clickPoint(BAR) : undefined}
        data-source={isSource || undefined}
        role={isSource ? "button" : undefined}
        aria-label={`${t("gx.backgammon.bar")}: ${n}`}
      >
        {Array.from({ length: Math.min(n, 3) }, (_, k) => (
          <Checker key={k} cx={cx} cy={barY(player, k)} mine={mine} ring={k === Math.min(n, 3) - 1 ? (from === BAR && mine ? "selected" : isSource ? "source" : undefined) : undefined} />
        ))}
        {n > 1 && (
          <text x={cx} y={barY(player, Math.min(n, 3) - 1) + 5} textAnchor="middle" fontSize={14} fontWeight={900} fill={mine ? "#2a211c" : "#f1e8d6"}>
            {n}
          </text>
        )}
      </g>
    );
  };

  return (
    <div className="board">
      <TurnBar
        toAct={active}
        mySeat={mySeat}
        deadline={deadline}
        seats={seats}
        extra={
          <>
            <HudChip>{t(`gx.backgammon.values.${view.variant}`)}</HudChip>
            <HudChip>{t("backgammon.matchTo", { n: view.matchLength })}</HudChip>
            <HudChip tone="gold">
              {view.scores[me]} – {view.scores[opp]}
            </HudChip>
            {cube.enabled && <HudChip tone="brand">{t(cubeLabel, { n: cube.value })}</HudChip>}
            {cube.crawford && <HudChip tone="danger">{t("gx.backgammon.crawford")}</HudChip>}
          </>
        }
      />

      {showOpening && (
        <div className="notice fade-in">
          {t("gx.backgammon.starts", { name: name(view.toAct ?? 0), a: view.openingRoll![me]!, b: view.openingRoll![opp]! })}
          {view.openingTies.length > 0 && ` · ${t("gx.backgammon.ties", { n: view.openingTies.length })}`}
        </div>
      )}
      {lastGame && (view.phase === "over" || (lastGame.game === view.game - 1 && !view.lastMove && view.turnMoves.length === 0)) && (
        <div className="notice fade-in">
          {t("gx.backgammon.gameWon", { kind: resultKind, name: name(lastGame.winner), n: lastGame.points })}
          {view.phase === "over" && ` · ${t("gx.backgammon.matchWon", { name: name(lastGame.winner) })}`}
        </div>
      )}
      {lastPassed && <div className="notice fade-in">{t("gx.backgammon.noMoves", { name: name(view.lastMove!.player) })}</div>}
      {view.phase === "cube" && cube.offer && (
        <div className="notice fade-in">{t("gx.backgammon.offer", { name: name(cube.offer.from), n: cube.offer.value })}</div>
      )}

      <div className="bg-layout">
        <div className="bg-opp">
          <SeatTag seat={opp} seats={seats} active={active === opp} compact>
            <span className="inline-block size-3 rounded-full bg-[#1b1512] border border-white/40" aria-hidden="true" />
            <SeatStat label={t("backgammon.pips")} value={view.pips[opp]} />
            <SeatStat label={t("gx.backgammon.borneOff")} value={`${pos.off[opp]}/15`} tone="gold" />
            {pos.bar[opp]! > 0 && <SeatStat label={t("gx.backgammon.bar")} value={pos.bar[opp]} tone="bad" />}
          </SeatTag>
        </div>

        <svg viewBox={`0 0 ${W} ${H}`} className="bg-board" role="img" aria-label={t("games.backgammon.name")}>
          <BackgammonDefs />

          <rect x={0} y={0} width={W} height={H} rx={16} fill="url(#walnut)" />
          <rect x={0} y={0} width={W} height={H} rx={16} fill="url(#grain)" />
          <rect x={1} y={1} width={W - 2} height={H - 2} rx={15} fill="none" stroke="rgba(255,235,200,0.18)" strokeWidth={1.2} />

          {[X0, BAR_X + BARW].map((x) => (
            <g key={x}>
              <rect x={x} y={FR} width={6 * PW} height={FIELD_H} rx={3} fill="url(#leather)" />
              <rect x={x} y={FR} width={6 * PW} height={FIELD_H} rx={3} fill="none" stroke="rgba(0,0,0,0.6)" strokeWidth={2.4} />
            </g>
          ))}

          {/* Bar */}
          <rect x={BAR_X + 4} y={FR} width={BARW - 8} height={FIELD_H} rx={4} fill="rgba(0,0,0,0.28)" />
          <text x={BAR_X + BARW / 2} y={H / 2 + 4} textAnchor="middle" fontSize={8.5} fontWeight={800} fill="rgba(255,235,200,0.45)">
            {cube.enabled && cube.owner === null ? "" : t("gx.backgammon.bar").toUpperCase()}
          </text>

          {/* Bear-off trays: opponent top, mine bottom */}
          <rect x={TRAY_X} y={FR} width={TRAY} height={FIELD_H} rx={4} fill="#111513" stroke="rgba(0,0,0,0.6)" strokeWidth={2} />
          <line x1={TRAY_X} y1={H / 2} x2={TRAY_X + TRAY} y2={H / 2} stroke="#2c3431" strokeWidth={4} />
          {Array.from({ length: Math.min(pos.off[opp] ?? 0, 15) }, (_, k) => (
            <rect key={`o${k}`} x={TRAY_X + 5} y={FR + 6 + k * 11} width={TRAY - 10} height={8.5} rx={3} fill="url(#chk-ebony)" stroke="#000" strokeWidth={0.6} />
          ))}
          {Array.from({ length: Math.min(pos.off[me] ?? 0, 15) }, (_, k) => (
            <rect key={`m${k}`} x={TRAY_X + 5} y={H - FR - 14.5 - k * 11} width={TRAY - 10} height={8.5} rx={3} fill="url(#chk-ivory)" stroke="#a8987a" strokeWidth={0.6} />
          ))}

          {Array.from({ length: 24 }, (_, i) => i + 1).map((rel) => {
            const { x, top } = pointX(rel);
            const y0 = top ? FR : H - FR;
            const y1 = top ? FR + PL : H - FR - PL;
            const isSource = sources.has(rel);
            const isTarget = from !== null && targetSet.has(rel);
            const isSelected = from === rel;
            const n = stonesAt(rel);
            const count = Math.abs(n);
            const mine = n > 0;
            const hittable = isTarget && n === -1;
            const cx = x + PW / 2;
            const shown = Math.min(count, 5);
            const landY = stackY(top, Math.min(hittable ? 0 : count, 4), count + 1);
            return (
              <g
                key={rel}
                onClick={() => clickPoint(rel)}
                data-point={rel}
                data-source={isSource || undefined}
                data-target={isTarget || undefined}
                role={isSource || isTarget ? "button" : undefined}
                aria-label={`${t("backgammon.point")} ${rel}${hittable ? ` · ${t("gx.backgammon.hit")}` : ""}`}
              >
                <rect x={x} y={top ? FR : H / 2} width={PW} height={HALF} fill="transparent" />
                <polygon points={`${x + 1.5},${y0} ${x + PW - 1.5},${y0} ${cx},${y1}`} fill={rel % 2 ? "url(#pt-ivory)" : "url(#pt-wine)"} />
                {isTarget && <polygon points={`${x + 1.5},${y0} ${x + PW - 1.5},${y0} ${cx},${y1}`} fill={hittable ? "rgba(255,92,99,0.28)" : "rgba(79,202,148,0.32)"} stroke={hittable ? "#ff5c63" : "#4fca94"} strokeWidth={2.2} />}
                {isSelected && <polygon points={`${x + 1.5},${y0} ${x + PW - 1.5},${y0} ${cx},${y1}`} fill="rgba(242,181,68,0.16)" stroke="#f2b544" strokeWidth={2} />}

                {Array.from({ length: shown }, (_, k) => {
                  const topStone = k === shown - 1;
                  const ring = topStone ? (isSelected ? "selected" : isSource ? "source" : hittable ? "hit" : undefined) : undefined;
                  return <Checker key={k} cx={cx} cy={stackY(top, k, count)} mine={mine} ring={ring} />;
                })}
                {count > 5 && (
                  <text x={cx} y={stackY(top, 4, count) + 5} textAnchor="middle" fontSize={14} fontWeight={900} fill={mine ? "#2a211c" : "#f1e8d6"}>
                    {count}
                  </text>
                )}
                {isTarget && !hittable && (
                  <circle cx={cx} cy={landY} r={R - 1} fill="rgba(79,202,148,0.25)" stroke="#4fca94" strokeWidth={2} strokeDasharray="4 3" className="bg-target-pulse" />
                )}
                {blocked.has(rel) && (
                  <g aria-hidden="true">
                    <line x1={cx - 9} y1={y1 + (top ? -14 : 14) - 9} x2={cx + 9} y2={y1 + (top ? -14 : 14) + 9} stroke="#ff5c63" strokeWidth={3} />
                    <line x1={cx + 9} y1={y1 + (top ? -14 : 14) - 9} x2={cx - 9} y2={y1 + (top ? -14 : 14) + 9} stroke="#ff5c63" strokeWidth={3} />
                  </g>
                )}
                <text x={cx} y={top ? FR - 4.5 : H - 4.5} textAnchor="middle" fontSize={9.5} fontWeight={700} fill={rel <= 6 ? "#f2b544" : "rgba(255,235,200,0.6)"}>
                  {rel}
                </text>
              </g>
            );
          })}

          {renderBar(opp)}
          {renderBar(me)}

          {/* Bear-off destination */}
          {from !== null && targetSet.has(OFF) && (
            <g onClick={() => choose(OFF)} data-point={0} data-target role="button" aria-label={t("gx.backgammon.bearOff")}>
              <rect x={TRAY_X + 1} y={H / 2 + 3} width={TRAY - 2} height={HALF - 4} rx={4} fill="rgba(79,202,148,0.35)" stroke="#4fca94" strokeWidth={2.4} />
              <text x={TRAY_X + TRAY / 2} y={H / 2 + HALF / 2} textAnchor="middle" fontSize={12} fontWeight={900} fill="#ffffff">
                ↓
              </text>
            </g>
          )}

          {/* Doubling cube: centred on the bar, or on its owner's side */}
          {cube.enabled && <Cube value={cube.offer ? cube.offer.value : cube.value} x={cubeX} y={cubeY} faded={cube.offer !== null} />}

          {/* Dice of the turn: played dice fade, the turn ends when they are removed */}
          <g key={`${view.game}:${view.toAct}:${view.roll.join(",")}`}>
            {shownDice.map(({ d, used }, i) => (
              <g key={i} opacity={used ? 0.35 : 1}>
                <Die value={d} x={diceCx - 46 + i * 54} y={H / 2 - 19} />
              </g>
            ))}
            {isDouble && current.dice.length > 0 && (
              <g transform={`translate(${diceCx + 64} ${H / 2 - 11})`}>
                <rect width={30} height={22} rx={11} fill="#f2b544" />
                <text x={15} y={15.5} textAnchor="middle" fontSize={12} fontWeight={900} fill="#1b1405">
                  ×{current.dice.length}
                </text>
              </g>
            )}
          </g>
        </svg>

        <div className="bg-me">
          <SeatTag seat={me} seats={seats} active={active === me}>
            <span className="inline-block size-3 rounded-full bg-[#f1e8d6] border border-[#a8987a]" aria-hidden="true" />
            <SeatStat label={t("backgammon.pips")} value={view.pips[me]} />
            <SeatStat label={t("gx.backgammon.borneOff")} value={`${pos.off[me]}/15`} tone="gold" />
            {pos.bar[me]! > 0 && <SeatStat label={t("gx.backgammon.bar")} value={pos.bar[me]} tone="bad" />}
          </SeatTag>
        </div>
      </div>

      {mySeat !== null && view.phase !== "over" && (
        <div className="action-bar fade-in">
          {view.phase === "preroll" && view.toAct === mySeat && (
            <>
              {view.you?.canDouble && cube.next !== null && (
                <button className="btn-secondary btn-lg" onClick={() => onAction({ type: "double" })}>
                  {t("gx.backgammon.double", { n: cube.next })}
                </button>
              )}
              <button className="btn-primary btn-lg px-8" onClick={() => onAction({ type: "roll" })}>
                <Dices size={17} /> {t("backgammon.roll")}
              </button>
            </>
          )}
          {view.phase === "cube" && cube.offer && responder === mySeat && (
            <>
              <button className="btn-secondary btn-lg" onClick={() => onAction({ type: "drop" })}>
                <ThumbsDown size={16} /> {t("gx.backgammon.drop")}
              </button>
              <button className="btn-primary btn-lg px-8" onClick={() => onAction({ type: "take" })}>
                <ThumbsUp size={16} /> {t("gx.backgammon.take")}
              </button>
            </>
          )}
          {view.phase === "cube" && cube.offer && cube.offer.from === mySeat && (
            <span className="action-hint">{t("gx.backgammon.waitAnswer", { n: cube.offer.value })}</span>
          )}
          {myMove && staging && (
            <>
              <span className={`action-hint w-full sm:w-auto text-center ${complete ? "!text-[#4fca94]" : ""}`}>
                {complete
                  ? t("ui.movesReady")
                  : pos.bar[me]! > 0
                    ? t("gx.backgammon.enterFirst")
                    : from !== null
                      ? t("ui.selectDestination")
                      : t("ui.selectChecker")}
              </span>
              {staged.length > 0 && (
                <button className="btn-secondary btn-sm" onClick={() => (setStaged((s) => s.slice(0, -1)), setFrom(null))}>
                  <Undo2 size={14} /> {t("gx.backgammon.stepBack")}
                </button>
              )}
              {staged.length > 1 && (
                <button className="btn-secondary btn-sm" onClick={() => (setStaged([]), setFrom(null))}>
                  <RotateCcw size={14} /> {t("gx.backgammon.reset")}
                </button>
              )}
              <button
                className="btn-primary btn-lg px-7"
                disabled={!complete}
                onClick={() => {
                  onAction({ type: "move", moves: staged.map((m) => ({ from: m.from, to: m.to, die: m.die })) });
                  setSent(true);
                }}
              >
                <Check size={16} /> {t("gx.backgammon.removeDice")}
              </button>
            </>
          )}
          {myMove && !staging && (
            <span className="action-hint w-full sm:w-auto text-center">
              {pos.bar[me]! > 0 ? t("gx.backgammon.enterFirst") : from !== null ? t("ui.selectDestination") : t("ui.selectChecker")}
              {" · "}
              {t("gx.backgammon.movesFinal")}
              {" · "}
              {t("gx.backgammon.movesLeft", { n: maxDiceToPlay(current, rules) })}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

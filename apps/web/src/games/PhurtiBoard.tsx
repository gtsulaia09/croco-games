import { useCallback, useMemo, useState, type CSSProperties } from "react";
import { Crown, Layers, ListChecks, Sparkles, Trophy, Wand2, X } from "lucide-react";
import { bestCapture, captureValue, CAPTURE_SUM, comboKey, jackTakes, optionsFor, sumCombinations, type DealResult, type PhurtiView } from "@corpo/game-engine/games/phurti";
import { useT } from "../i18n";
import { cardLabel } from "../components/ui";
import { PlayingCard } from "./cards";
import { sortHand } from "./cardOrder";
import { tiltFor, useSeatName, type BoardProps } from "./common";
import { ActionSheet } from "./ui/ActionSheet";
import { GameHud, HudFact } from "./ui/GameHud";
import { GameNotification, type TableNotice } from "./ui/GameNotification";
import { GameTable } from "./ui/GameTable";
import { PlayerHand } from "./ui/PlayerHand";
import { PlayerSeat, SeatNumber } from "./ui/PlayerSeat";
import "./phurti.css";
import { phurtiCues } from "./sound/cues";
import { useGameSounds } from "./sound/useGameSounds";

const rank = (c: string) => c[0]!;
const isJack = (c: string) => rank(c) === "J";
const isPairCard = (c: string) => rank(c) === "Q" || rank(c) === "K";
const groupSum = (g: readonly string[]) => g.reduce((s, c) => s + (captureValue(c) ?? 0), 0);

/** One side's captured pile: card count, clubs and the two scoring cards. */
function PileFacts({ pile }: { pile: PhurtiView["piles"][number] | undefined }) {
  const t = useT();
  if (!pile) return null;
  return (
    <span className="phu-pile" title={t("gx.phurti.pileTitle", { n: pile.cards, c: pile.clubs })}>
      <span className="phu-pile-n">
        <Layers size={12} aria-hidden="true" /> <b>{pile.cards}</b>
      </span>
      <span className="phu-pile-n" data-tone="club">
        ♣ <b>{pile.clubs}</b>
      </span>
      {pile.tenDiamonds && (
        <span className="phu-badge" data-red="true">
          10♦
        </span>
      )}
      {pile.twoClubs && <span className="phu-badge">2♣</span>}
    </span>
  );
}

/** The deal-end breakdown: every scoring category per side, the table remainder and the match score. */
function DealBreakdown({ deal, sideName, target }: { deal: DealResult; sideName(side: number): string; target: number }) {
  const t = useT();
  const sides = [0, 1];
  const rows: Array<{ key: string; label: string; detail?: (s: number) => string; pts: number[] }> = [
    { key: "cards", label: t("gx.phurti.mostCards"), detail: (s) => String(deal.cards[s] ?? 0), pts: deal.points.cards },
    { key: "clubs", label: t("gx.phurti.mostClubs"), detail: (s) => String(deal.clubs[s] ?? 0), pts: deal.points.clubs },
    { key: "td", label: t("gx.phurti.tenDiamonds"), pts: deal.points.tenDiamonds },
    { key: "tc", label: t("gx.phurti.twoClubs"), pts: deal.points.twoClubs },
  ];
  return (
    <div className="phu-breakdown">
      <table>
        <thead>
          <tr>
            <th />
            {sides.map((s) => (
              <th key={s}>{sideName(s)}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key}>
              <th scope="row">{r.label}</th>
              {sides.map((s) => (
                <td key={s} data-on={(r.pts[s] ?? 0) > 0 ? "true" : "false"}>
                  {r.detail && <span className="phu-detail">{r.detail(s)}</span>}
                  <b>{(r.pts[s] ?? 0) > 0 ? `+${r.pts[s]}` : "—"}</b>
                </td>
              ))}
            </tr>
          ))}
          <tr className="phu-total">
            <th scope="row">{t("gx.phurti.dealPoints")}</th>
            {sides.map((s) => (
              <td key={s}>
                <b>+{deal.total[s] ?? 0}</b>
              </td>
            ))}
          </tr>
          <tr className="phu-total">
            <th scope="row">{t("gx.phurti.matchPoints", { n: target })}</th>
            {sides.map((s) => (
              <td key={s}>
                <b>{deal.scores[s] ?? 0}</b>
              </td>
            ))}
          </tr>
        </tbody>
      </table>
      <p className="phu-remainder">
        {deal.remainder.cards.length === 0
          ? t("gx.phurti.noRemainder")
          : deal.remainder.side === null
            ? t("gx.phurti.remainderUnclaimed", { n: deal.remainder.cards.length })
            : t("gx.phurti.remainderTo", { name: sideName(deal.remainder.side), n: deal.remainder.cards.length })}
      </p>
      <p className="phu-rule-note">{t("gx.phurti.scoringNote")}</p>
    </div>
  );
}

export default function PhurtiBoard({ view, mySeat, seats, deadline, onAction }: BoardProps<PhurtiView>) {
  useGameSounds(view, mySeat, phurtiCues);
  const t = useT();
  const name = useSeatName(seats);
  const [picked, setPicked] = useState<string | null>(null);
  const [groups, setGroups] = useState<string[][]>([]);
  const [building, setBuilding] = useState<string[]>([]);
  const [sheet, setSheet] = useState(false);
  const [seenDeal, setSeenDeal] = useState<number | null>(view.lastDeal?.deal ?? null);

  const me = mySeat ?? 0;
  const four = view.players === 4;
  const mySide = view.sideOf[me] ?? 0;
  const myTurn = view.toAct !== null && view.toAct === mySeat;
  const hand = useMemo(() => sortHand(view.you?.hand ?? []), [view.you?.hand]);
  const table = view.table;

  // A finished deal opens its breakdown once (the next deal has already been dealt).
  if (view.lastDeal && view.lastDeal.deal !== seenDeal) {
    setSeenDeal(view.lastDeal.deal);
    setSheet(true);
  }

  // The choice is only valid for the current table and hand.
  const sig = `${view.deal}|${table.join(",")}|${hand.join(",")}|${myTurn}`;
  const [sigSeen, setSigSeen] = useState(sig);
  if (sig !== sigSeen) {
    setSigSeen(sig);
    setPicked(null);
    setGroups([]);
    setBuilding([]);
  }

  const sideName = (side: number) => {
    if (!four) return name(side);
    if (mySeat === null) return `${name(side)} + ${name(side + 2)}`;
    return side === mySide ? t("gx.phurti.us") : t("gx.phurti.them");
  };

  const card = picked && hand.includes(picked) ? picked : null;
  const value = card ? captureValue(card) : null;
  const need = value !== null ? CAPTURE_SUM - value : null;
  const used = new Set(groups.flat());

  // Table cards that can still extend the combination being built.
  const available = useMemo(() => {
    const out = new Set<string>();
    if (!card || !myTurn) return out;
    if (isJack(card)) return out;
    if (isPairCard(card)) {
      for (const c of table) if (rank(c) === rank(card)) out.add(c);
      return out;
    }
    const free = table.filter((c) => !used.has(c));
    // A combination identical to one already chosen is an alternative, not an extra capture.
    const chosenKeys = new Set(groups.map(comboKey));
    for (const g of sumCombinations(free, need!)) if (!chosenKeys.has(comboKey(g)) && building.every((c) => g.includes(c))) g.forEach((c) => out.add(c));
    building.forEach((c) => out.delete(c));
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [card, myTurn, table, groups, building, need]);

  const sweep = card && isJack(card) ? new Set(jackTakes(table)) : null;
  const options = useMemo(() => (card ? optionsFor(table, card) : []), [card, table]);
  const best = useMemo(() => (card ? bestCapture(table, card) : null), [card, table]);
  const canCapture = Boolean(card && (isJack(card) ? (sweep?.size ?? 0) > 0 : options.some((a) => a.captures)));

  function pick(c: string) {
    setPicked((cur) => (cur === c ? null : c));
    setGroups([]);
    setBuilding([]);
  }

  function tapTable(c: string) {
    if (!card || !myTurn || isJack(card)) return;
    if (isPairCard(card)) {
      if (rank(c) !== rank(card)) return;
      setGroups((g) => (g[0]?.[0] === c ? [] : [[c]]));
      return;
    }
    const gi = groups.findIndex((g) => g.includes(c));
    if (gi >= 0) {
      setGroups(groups.filter((_, i) => i !== gi));
      return;
    }
    if (building.includes(c)) {
      setBuilding(building.filter((x) => x !== c));
      return;
    }
    if (!available.has(c)) return;
    const next = [...building, c];
    if (groupSum(next) === need) {
      setGroups([...groups, next]);
      setBuilding([]);
    } else setBuilding(next);
  }

  function send(captures?: string[][]) {
    if (!card) return;
    onAction(captures && captures.length ? { type: "play", card, captures } : { type: "play", card });
    setPicked(null);
    setGroups([]);
    setBuilding([]);
  }

  const closeSheet = useCallback(() => setSheet(false), []);

  // Seats around the table, from my point of view (partner opposite).
  const opp = (me + 1) % view.players;
  const west = (me + 1) % 4;
  const north = (me + 2) % 4;
  const east = (me + 3) % 4;

  function renderSeat(s: number, layout: "row" | "column") {
    const side = view.sideOf[s] ?? 0;
    const ours = side === mySide && mySeat !== null;
    return (
      <PlayerSeat seat={s} seats={seats} active={view.toAct === s} deadline={deadline} dealer={view.dealer === s} you={s === mySeat} layout={layout} cards={s !== mySeat ? (view.handCounts[s] ?? 0) : undefined}>
        {four && s !== mySeat && (
          <span className="pseat-flag" data-tone={ours ? "team" : "info"}>
            {ours ? t("gx.phurti.partner") : t("gx.phurti.them")}
          </span>
        )}
        {!four && <SeatNumber value={`${view.scores[side] ?? 0}/${view.targetPoints}`} tone="gold" />}
        {view.lastCapture?.seat === s && <SeatNumber value={t("gx.phurti.lastCaptureShort")} tone="muted" />}
      </PlayerSeat>
    );
  }

  // Last move, shown as a notice and in the strip above the table cards.
  const lp = view.lastPlay;
  const lpTaken = lp ? lp.groups.flat().length : 0;
  const lpText = lp
    ? lp.kind === "place"
      ? t("gx.phurti.placed", { name: name(lp.seat), card: cardLabel(lp.card) })
      : lp.kind === "sweep"
        ? t("gx.phurti.swept", { name: name(lp.seat), n: lpTaken })
        : t("gx.phurti.took", { name: name(lp.seat), card: cardLabel(lp.card), n: lpTaken })
    : null;
  const playNotice: TableNotice | null =
    lp && lp.kind !== "place"
      ? { id: `p-${view.deal}-${lp.seat}-${lp.card}`, tone: view.sideOf[lp.seat] === mySide && mySeat !== null ? "win" : "info", icon: lp.kind === "sweep" ? <Sparkles size={15} /> : <Crown size={15} />, text: lpText }
      : null;
  const ld = view.lastDeal;
  const dealNotice: TableNotice | null = ld ? { id: `d-${ld.deal}`, tone: "gold", icon: <Trophy size={15} />, text: t("gx.phurti.dealDone", { n: ld.deal, a: ld.total[mySide] ?? 0, b: ld.total[1 - mySide] ?? 0 }) } : null;
  const notice = lp ? playNotice : dealNotice;

  // Hint for the dock: a few words once a card is chosen (playable cards are lit before that).
  let hint = "";
  if (card) {
    if (isJack(card)) hint = (sweep?.size ?? 0) > 0 ? t("gx.phurti.hintJack", { n: sweep!.size }) : t("gx.phurti.hintJackNothing");
    else if (!canCapture) hint = t("gx.phurti.hintNoCapture");
    else if (isPairCard(card)) hint = t(rank(card) === "Q" ? "gx.phurti.hintQueen" : "gx.phurti.hintKing");
    else hint = building.length ? t("gx.phurti.hintBuilding", { sum: groupSum(building) + value!, n: CAPTURE_SUM }) : t("gx.phurti.hintSum", { card: cardLabel(card), need: need! });
  }

  const tableState = (c: string): string => {
    if (sweep) return sweep.has(c) ? "sweep" : "keep";
    if (used.has(c)) return "taken";
    if (building.includes(c)) return "building";
    if (card && myTurn) return available.has(c) ? "available" : "dim";
    return "idle";
  };
  const groupIndex = (c: string) => groups.findIndex((g) => g.includes(c));

  const centre = (
    <div className="phu-center" data-players={view.players}>
      <div className="phu-topline">
        <div className="phu-deck" title={t("game.stock", { n: view.deckCount })}>
          {view.deckCount > 0 ? <PlayingCard back size="mini" /> : <span className="phu-deck-empty" />}
          <span>
            <b>{view.deckCount}</b> <span className="phu-deck-word">{t("table.deck")}</span>
          </span>
        </div>
        {lpText && (
          <div className="phu-last" data-kind={lp!.kind}>
            <PlayingCard card={lp!.card} size="mini" />
            <span className="truncate">{lpText}</span>
          </div>
        )}
      </div>

      <div className="phu-table" role="group" aria-label={t("gx.phurti.table")} data-picking={card && myTurn ? "true" : "false"}>
        {table.length === 0 && <span className="phu-empty">{t("gx.phurti.emptyTable")}</span>}
        {table.map((c) => {
          const st = tableState(c);
          const gi = groupIndex(c);
          const live = st === "available" || st === "building" || st === "taken";
          return (
            <span key={c} className="phu-tcard" data-state={st} style={{ "--tilt": tiltFor(c, 3) } as CSSProperties}>
              <PlayingCard card={c} size="trick" playable={st !== "dim"} onClick={live ? () => tapTable(c) : undefined} selected={st === "taken" || st === "building"} />
              {gi >= 0 && <i className="phu-gtag">{gi + 1}</i>}
            </span>
          );
        })}
      </div>

      <div className="phu-score" role="group" aria-label={t("table.matchScore")}>
        <div className="phu-score-head">
          <span>{t("table.matchScore")}</span>
          <b>{t("table.target", { n: view.targetPoints })}</b>
          {ld && (
            <button type="button" className="phu-link" onClick={() => setSheet(true)}>
              <ListChecks size={13} /> {t("gx.phurti.lastDeal")}
            </button>
          )}
        </div>
        {[mySeat === null ? 0 : mySide, mySeat === null ? 1 : 1 - mySide].map((side) => (
          <div key={side} className="phu-score-row" data-you={side === mySide && mySeat !== null ? "true" : "false"}>
            <span className="phu-score-name truncate">
              {view.lastCapture?.side === side && <Crown size={11} aria-label={t("gx.phurti.lastCapture")} />}
              {sideName(side)}
            </span>
            <PileFacts pile={view.piles[side]} />
            <b className="phu-score-pts">{view.scores[side] ?? 0}</b>
          </div>
        ))}
      </div>

      {view.phase === "over" && (
        <div className="pstage-wait" data-tone="gold">
          <Trophy size={16} /> {t("gx.phurti.matchWon", { name: sideName((view.scores[0] ?? 0) > (view.scores[1] ?? 0) ? 0 : 1) })}
        </div>
      )}
    </div>
  );

  return (
    <div className="pboard" data-game="phurti">
      <GameHud
        toAct={view.toAct}
        mySeat={mySeat}
        seats={seats}
        chips={
          <>
            <HudFact value={t("game.hand", { n: view.deal })} />
            <HudFact label={t("table.deck")} value={view.deckCount} optional />
          </>
        }
      />

      <GameTable shape={four ? "oval" : "duel"} label={t("games.phurti.name")} className="phu-felt" overlay={<GameNotification notice={notice} />}>
        {four ? (
          <div className="pj-grid phu-grid4">
            <div data-area="n">{renderSeat(north, "row")}</div>
            <div data-area="w">{renderSeat(west, "column")}</div>
            <div data-area="e">{renderSeat(east, "column")}</div>
            <div data-area="c">{centre}</div>
            <div data-area="s">{renderSeat(me, "row")}</div>
          </div>
        ) : (
          <div className="phu-grid2">
            <div className="phu-seat">{renderSeat(opp, "row")}</div>
            {centre}
            <div className="phu-seat">{renderSeat(me, "row")}</div>
          </div>
        )}
      </GameTable>

      {mySeat !== null && view.you && (
        <div className="pdock">
          {myTurn && card && (
            <div className="phu-actions" role="group" aria-label={hint}>
              {hint && <span className="phu-actions-hint">{hint}</span>}
              {card && isJack(card) && (
                <button type="button" className="btn-gold btn-lg px-6" onClick={() => send()}>
                  <Sparkles size={16} /> {(sweep?.size ?? 0) > 0 ? t("gx.phurti.playPhurti", { n: sweep!.size }) : t("gx.phurti.place")}
                </button>
              )}
              {card && !isJack(card) && (
                <>
                  {canCapture && (
                    <button type="button" className="btn-primary btn-lg px-6" disabled={groups.length === 0 || building.length > 0} onClick={() => send(groups)}>
                      {t("gx.phurti.capture", { n: groups.flat().length })}
                    </button>
                  )}
                  {canCapture && best && (
                    <button type="button" className="btn-secondary btn-lg px-4" onClick={() => send(best)} title={t("gx.phurti.bestHint")}>
                      <Wand2 size={15} /> {t("gx.phurti.best", { n: best.flat().length })}
                    </button>
                  )}
                  {(groups.length > 0 || building.length > 0) && (
                    <button
                      type="button"
                      className="btn-secondary btn-lg px-3"
                      aria-label={t("gx.phurti.clear")}
                      onClick={() => {
                        setGroups([]);
                        setBuilding([]);
                      }}
                    >
                      <X size={15} />
                    </button>
                  )}
                  <button type="button" className="btn-secondary btn-lg px-5" onClick={() => send()}>
                    {t("gx.phurti.place")}
                  </button>
                </>
              )}
            </div>
          )}
          <PlayerHand
            label={t("game.yourHand")}
            mode="select"
            dealKey={`${view.deal}-${view.deckCount}`}
            active={myTurn}
            onPick={pick}
            cards={hand.map((c) => ({ card: c, selected: c === card }))}
          />
        </div>
      )}

      <ActionSheet open={sheet && ld !== null} onClose={closeSheet} title={ld ? t("gx.phurti.dealResult", { n: ld.deal }) : ""} subtitle={t("gx.phurti.dealResultSub")}>
        {ld && <DealBreakdown deal={ld} sideName={sideName} target={view.targetPoints} />}
      </ActionSheet>
    </div>
  );
}

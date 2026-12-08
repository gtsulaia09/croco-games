import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowRightLeft, Flag, Hand, LogOut, ShieldCheck, Swords, Trophy, X } from "lucide-react";
import { actionError, beats, tableRanks, type DurakAction, type DurakView } from "@croco/game-engine/games/durak";
import { useT } from "../i18n";
import { cardLabel } from "../components/ui";
import { sortHand } from "./cardOrder";
import { opponentsOrder, useSeatName, type BoardProps } from "./common";
import { BattleExit, DurakDiscard, DurakStock, DurakSummaryPanel, FieldPair, useCardDrag, type DropTarget } from "./durakParts";
import { ActionSheet } from "./ui/ActionSheet";
import { GameHud, HudFact, TrumpFact } from "./ui/GameHud";
import { GameNotification, type TableNotice } from "./ui/GameNotification";
import { GameTable } from "./ui/GameTable";
import { rememberCardRect } from "./ui/motion";
import { PlayerHand } from "./ui/PlayerHand";
import { PlayerSeat } from "./ui/PlayerSeat";
import "./durak.css";
import { durakCues } from "./sound/cues";
import { useGameSounds } from "./sound/useGameSounds";

const rank = (c: string) => c[0]!;

/**
 * Duraka (დურაკა): attack, cover, throw in, transfer or take. Every legality check comes from the
 * engine (`actionError` on this seat's view), so the board never offers an illegal move.
 */
export default function DurakBoard({ view, mySeat, seats, deadline, onAction }: BoardProps<DurakView>) {
  useGameSounds(view, mySeat, durakCues);
  const t = useT();
  const name = useSeatName(seats);
  const boardRef = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [sheet, setSheet] = useState(false);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const me = mySeat;
  const you = view.you;
  const hand = useMemo(() => sortHand(you?.hand ?? [], { trump: view.trump }), [you?.hand, view.trump]);
  const b = view.battle;
  const over = view.phase === "over";
  const amActor = me !== null && view.actors.includes(me);
  const myTurn = me !== null && view.primary === me;
  const amDefender = me !== null && b?.defender === me;
  const amAttackerNow = me !== null && view.phase === "attack" && view.attacker === me;
  const room = b ? b.limit - b.pairs.length : 0;
  const ok = useCallback((a: DurakAction) => me !== null && !actionError(view, a), [view, me]);

  // A selection is only valid for the current table and hand.
  const sig = `${view.battles}|${b?.pairs.map((p) => p.attack + (p.defense ?? "")).join(",") ?? ""}|${hand.join(",")}|${b?.defender ?? ""}`;
  const [sigSeen, setSigSeen] = useState(sig);
  if (sig !== sigSeen) {
    setSigSeen(sig);
    setSelected([]);
  }
  const sel = selected.filter((c) => hand.includes(c));

  // The game ends: open the summary once.
  const [summarySeen, setSummarySeen] = useState(over);
  if (over && !summarySeen) {
    setSummarySeen(true);
    setSheet(true);
  }

  const uncovered = b ? b.pairs.filter((p) => !p.defense) : [];
  const ranks = useMemo(() => tableRanks(b), [b]);

  // What each hand card can do right now.
  const canCover = (c: string) => amDefender && view.phase === "defend" && uncovered.some((p) => beats(p.attack, c, view.trump));
  const canTransfer = (c: string) => amDefender && ok({ type: "transfer", cards: [c] });
  const canThrow = (c: string) => !amDefender && b !== null && room > 0 && ranks.has(rank(c)) && ok({ type: "throwIn", cards: [c] });
  const usable = (c: string) => (amAttackerNow ? true : canCover(c) || canTransfer(c) || canThrow(c));

  const send = (a: DurakAction, cards: string[] = []) => {
    for (const c of cards) rememberCardRect(c, boardRef.current?.querySelector(`.phand .pcard[data-card="${c}"]`) ?? null);
    onAction(a as unknown as Record<string, unknown>);
    setSelected([]);
  };

  const pick = (c: string) => {
    setSelected((cur) => {
      const now = cur.filter((x) => hand.includes(x));
      if (now.includes(c)) return now.filter((x) => x !== c);
      // Attack and transfer: one rank only. Cover: one card at a time. Throw-in: any matching cards.
      if (amAttackerNow || (amDefender && !canCover(c))) return now.length && rank(now[0]!) === rank(c) ? [...now, c] : [c];
      if (amDefender) return [c];
      return [...now, c];
    });
  };

  const coverWith = (card: string, attack: string) => {
    const a: DurakAction = { type: "cover", covers: [{ attack, card }] };
    if (ok(a)) send(a, [card]);
  };

  // Uncovered attack cards the selected card beats (tap one to cover it).
  const coverCard = amDefender && sel.length === 1 && canCover(sel[0]!) ? sel[0]! : null;
  const targets = new Set(coverCard ? uncovered.filter((p) => beats(p.attack, coverCard, view.trump)).map((p) => p.attack) : []);

  const attackAction: DurakAction | null = amAttackerNow && sel.length > 0 ? { type: "attack", cards: sel } : null;
  const throwAction: DurakAction | null = !amDefender && b && sel.length > 0 ? { type: "throwIn", cards: sel } : null;
  const transferAction: DurakAction | null = amDefender && sel.length > 0 ? { type: "transfer", cards: sel } : null;
  const transferCards = amDefender ? hand.filter(canTransfer) : [];

  const drop = (card: string, target: DropTarget) => {
    const cards = sel.includes(card) ? sel : [card];
    if (target.kind === "attack" && amDefender) return coverWith(card, target.card);
    if (amAttackerNow && ok({ type: "attack", cards })) return send({ type: "attack", cards }, cards);
    if (amDefender && ok({ type: "transfer", cards })) return send({ type: "transfer", cards }, cards);
    if (!amDefender && b && ok({ type: "throwIn", cards })) return send({ type: "throwIn", cards }, cards);
    if (amDefender && uncovered.length === 1) coverWith(card, uncovered[0]!.attack);
  };
  const drag = useCardDrag(amActor && !over, usable, drop);

  // ── Notices ───────────────────────────────────────────────────────────
  const lb = view.lastBattle;
  const transferKey = b && b.transfers > 0 ? `t-${view.battles}-${b.transfers}` : null;
  const notice: TableNotice | null = (() => {
    if (transferKey && b) return { id: transferKey, tone: "warn", icon: <ArrowRightLeft size={15} />, text: t("gx.durak.transferred", { name: name(b.lead), target: name(b.defender) }) };
    if (b?.taking) return { id: `k-${view.battles}`, tone: "warn", icon: <Hand size={15} />, text: t("gx.durak.takes", { name: name(b.defender) }) };
    if (lb)
      return lb.result === "beaten"
        ? { id: `b-${lb.number}`, tone: "info", icon: <ShieldCheck size={15} />, text: t("gx.durak.beatenBy", { name: name(lb.defender) }) }
        : { id: `b-${lb.number}`, tone: "warn", icon: <Hand size={15} />, text: t("gx.durak.took", { name: name(lb.defender), n: lb.cards.length }) };
    return null;
  })();

  // Cards of the last battle fly to the taker or the discard pile.
  const [exitSeen, setExitSeen] = useState(lb?.number ?? 0);
  const [exit, setExit] = useState<{ n: number; cards: string[]; to: number | "discard" } | null>(null);
  if (lb && lb.number !== exitSeen) {
    setExitSeen(lb.number);
    if (mounted) setExit({ n: lb.number, cards: lb.cards, to: lb.result === "taken" ? lb.defender : "discard" });
  }

  // ── Seats ─────────────────────────────────────────────────────────────
  const placeOf = (s: number) => {
    let place = 1;
    for (const g of view.summary?.finished ?? []) {
      if (g.includes(s)) return place;
      place += g.length;
    }
    return null;
  };
  const roleFlags = (s: number) => {
    const flags: Array<{ key: string; tone: "warn" | "info" | "team"; text: string; icon?: ReactNode }> = [];
    if (over) {
      if (view.summary?.durak === s) flags.push({ key: "durak", tone: "warn", text: t("gx.durak.durakBadge") });
      else {
        const p = placeOf(s);
        if (p) flags.push({ key: "place", tone: "team", text: t("gx.durak.place", { n: p }) });
      }
      return flags;
    }
    if (view.out[s]) flags.push({ key: "out", tone: "team", text: t("gx.durak.out") });
    if (view.attacker === s) flags.push({ key: "att", tone: "warn", text: t("gx.durak.attacker"), icon: <Swords size={11} /> });
    if (view.defender === s) flags.push({ key: "def", tone: "info", text: b?.taking ? t("gx.durak.taking") : t("gx.durak.defender"), icon: <ShieldCheck size={11} /> });
    if (b?.passed.includes(s)) flags.push({ key: "pass", tone: "team", text: t("gx.durak.passed") });
    return flags;
  };
  const renderSeat = (s: number, layout: "row" | "column") => (
    <PlayerSeat
      seat={s}
      seats={seats}
      active={view.primary === s}
      deadline={deadline}
      dealer={view.dealer === s}
      you={s === mySeat}
      layout={layout}
      cards={s !== mySeat ? (view.handCounts[s] ?? 0) : undefined}
      className="dk-seat"
    >
      {roleFlags(s).map((f) => (
        <span key={f.key} className="pseat-flag" data-tone={f.tone} data-icon={f.icon ? "true" : undefined} title={f.text}>
          {f.icon} <span className="dk-flag-text">{f.text}</span>
        </span>
      ))}
    </PlayerSeat>
  );
  const opponents = opponentsOrder(view.players, mySeat).filter((s) => s !== mySeat);

  // ── Battlefield ───────────────────────────────────────────────────────
  const openingText = (() => {
    if (b || over || view.battles > 0) return null;
    const fa = view.firstAttacker;
    if (fa.reason === "lowestTrump" && fa.card) return t("gx.durak.opensTrump", { name: name(fa.seat), card: cardLabel(fa.card) });
    if (fa.reason === "noTrump") return t("gx.durak.opensNoTrump", { name: name(fa.seat) });
    return t("gx.durak.opensLeft", { name: name(fa.seat) });
  })();

  const field = (
    <div className="dk-field" role="group" aria-label={t("gx.durak.field")} data-drop={amActor ? "field" : undefined} data-count={b?.pairs.length ?? 0}>
      {b ? (
        b.pairs.map((p) => (
          <FieldPair
            key={p.attack}
            pair={p}
            defender={b.defender}
            scope={boardRef}
            target={targets.has(p.attack)}
            dim={coverCard !== null && !p.defense && !targets.has(p.attack)}
            animate={mounted}
            onPick={targets.has(p.attack) && coverCard ? () => coverWith(coverCard, p.attack) : undefined}
            label={t("gx.durak.coverThis", { card: cardLabel(p.attack), with: coverCard ? cardLabel(coverCard) : "" })}
          />
        ))
      ) : exit ? (
        <BattleExit key={exit.n} cards={exit.cards} to={exit.to} scope={boardRef} onDone={() => setExit(null)} />
      ) : (
        <span className="dk-field-empty">{openingText ?? (amAttackerNow ? t("gx.durak.dropHere") : over ? t("game.finished") : t("gx.durak.waitAttack", { name: name(view.attacker ?? 0) }))}</span>
      )}
    </div>
  );

  const centre = (
    <div className="dk-centre">
      <div className="dk-piles">
        <DurakStock count={view.stockCount} trumpCard={view.trumpCard} trumpInStock={view.trumpInStock} trump={view.trump} />
        {b && (
          <span className="dk-limit" title={t("gx.durak.limitTitle", { n: b.limit })}>
            <b>
              {b.pairs.length}/{b.limit}
            </b>
            <span>{t("gx.durak.onTable")}</span>
          </span>
        )}
        <DurakDiscard count={view.discard.length} />
      </div>
      {field}
      {over && view.summary && (
        <button type="button" className="pstage-wait dk-over" data-tone="gold" onClick={() => setSheet(true)}>
          <Trophy size={16} />
          {view.summary.draw ? t("gx.durak.draw") : t("gx.durak.durakIs", { name: name(view.summary.durak!) })}
        </button>
      )}
    </div>
  );

  // ── Dock: hint and actions ────────────────────────────────────────────
  let hint: string | null = null;
  if (!over && me !== null && you) {
    if (amAttackerNow) hint = sel.length ? t("gx.durak.hintAttackSel", { name: name(view.defender ?? 0) }) : t("gx.durak.hintAttack", { name: name(view.defender ?? 0) });
    else if (amDefender && view.phase === "defend") {
      if (coverCard) hint = t("gx.durak.hintCoverTarget", { card: cardLabel(coverCard) });
      else if (sel.length && !canCover(sel[0]!)) hint = transferCards.includes(sel[0]!) ? t("gx.durak.hintTransferSel", { name: name(view.transferTarget ?? 0) }) : t("gx.durak.hintCannotBeat");
      else hint = transferCards.length ? t("gx.durak.hintDefendTransfer", { name: name(view.transferTarget ?? 0) }) : t("gx.durak.hintDefend");
    } else if (amDefender && b?.taking) hint = t("gx.durak.hintYouTake");
    else if (amActor && b && !amDefender) {
      const any = hand.some(canThrow);
      if (b.taking) hint = any ? t("gx.durak.hintTakingThrow", { name: name(b.defender), n: room }) : t("gx.durak.hintTakingNone", { name: name(b.defender) });
      else if (view.phase === "throwIn") hint = any ? t("gx.durak.hintThrowBeaten", { n: room }) : t("gx.durak.hintNothingToThrow");
      else if (any) hint = t("gx.durak.hintThrowEarly", { n: room });
    }
  }
  const passLabel = b?.taking ? t("gx.durak.done") : b && b.lead === me ? t("gx.durak.beaten") : t("gx.durak.pass");
  const showPass = myTurn && view.phase === "throwIn" && b !== null && !amDefender;
  const showTake = amDefender && view.phase === "defend";

  const actions = (
    <>
      {attackAction && (
        <button type="button" className="btn-gold btn-lg px-6" disabled={!ok(attackAction)} onClick={() => send(attackAction, sel)}>
          <Swords size={16} /> {sel.length > 1 ? t("gx.durak.attackN", { n: sel.length }) : t("gx.durak.attack")}
        </button>
      )}
      {coverCard && targets.size === 1 && (
        <button type="button" className="btn-gold btn-lg px-6" onClick={() => coverWith(coverCard, [...targets][0]!)}>
          <ShieldCheck size={16} /> {t("gx.durak.cover")}
        </button>
      )}
      {transferAction && ok(transferAction) && (
        <button type="button" className="btn-primary btn-lg px-5" onClick={() => send(transferAction, sel)}>
          <ArrowRightLeft size={16} /> {t("gx.durak.transfer")}
        </button>
      )}
      {throwAction && (
        <button type="button" className="btn-primary btn-lg px-5" disabled={!ok(throwAction)} onClick={() => send(throwAction, sel)}>
          {sel.length > 1 ? t("gx.durak.throwInN", { n: sel.length }) : t("gx.durak.throwIn")}
        </button>
      )}
      {showTake && (
        <button type="button" className="btn-danger btn-lg px-5" onClick={() => send({ type: "take" })}>
          <Hand size={16} /> {t("gx.durak.take")}
        </button>
      )}
      {showPass && (
        <button type="button" className="btn-secondary btn-lg px-5" onClick={() => send({ type: "pass" })}>
          <Flag size={15} /> {passLabel}
        </button>
      )}
      {sel.length > 0 && (
        <button type="button" className="btn-secondary btn-lg px-3" aria-label={t("gx.durak.clear")} onClick={() => setSelected([])}>
          <X size={15} />
        </button>
      )}
    </>
  );
  const hasActions = Boolean(attackAction || coverCard || (transferAction && ok(transferAction)) || throwAction || showTake || showPass);

  const closeSheet = useCallback(() => setSheet(false), []);
  const two = view.players === 2;

  return (
    <div ref={boardRef} className="pboard" data-game="durak" data-players={view.players}>
      <GameHud
        toAct={view.primary}
        mySeat={mySeat}
        seats={seats}
        chips={
          <>
            <TrumpFact suit={view.trump} />
            <HudFact label={t("gx.durak.battleLabel")} value={view.battles + (over ? 0 : 1)} optional />
          </>
        }
      />

      <GameTable shape={two ? "duel" : "oval"} label={t("games.durak.name")} className="dk-table" overlay={<GameNotification notice={notice} />}>
        <div className="dk-layout">
          <div className="dk-opps" data-count={opponents.length}>
            {opponents.map((s) => (
              <div key={s} className="dk-opp" data-out={view.out[s] ? "true" : "false"}>
                {renderSeat(s, "row")}
              </div>
            ))}
          </div>
          {centre}
          {mySeat !== null && <div className="dk-me">{renderSeat(mySeat, "row")}</div>}
        </div>
      </GameTable>

      {mySeat !== null && you && (
        <div className="pdock dk-dock">
          {(hint || hasActions) && (
            <div className="dk-actions" role="group" aria-label={hint ?? t("gx.durak.actions")}>
              {hint && <span className="dk-actions-hint">{hint}</span>}
              {actions}
            </div>
          )}
          {view.out[mySeat] && !over && (
            <p className="pstage-wait dk-out-note" data-tone="teal">
              <LogOut size={15} /> {t("gx.durak.youAreOut")}
            </p>
          )}
          <div className="dk-hand" onPointerDown={drag.onPointerDown} onClickCapture={drag.onClickCapture} data-dragging={drag.dragging ? "true" : "false"}>
            <PlayerHand
              label={t("game.yourHand")}
              mode="select"
              // One key per game: keying on the battle count re-dealt the whole hand after every battle.
              dealKey={view.trumpCard}
              active={amActor && !over}
              onPick={pick}
              cards={hand.map((c) => ({ card: c, selected: sel.includes(c), playable: usable(c) }))}
            />
          </div>
          {drag.layer}
        </div>
      )}

      <ActionSheet open={sheet && view.summary !== null} onClose={closeSheet} title={t("gx.durak.summaryTitle")} subtitle={t(`gx.durak.values.${view.variant}`)}>
        {view.summary && <DurakSummaryPanel summary={view.summary} players={view.players} name={name} mySeat={mySeat} />}
      </ActionSheet>
    </div>
  );
}

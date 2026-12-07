import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Crown, Star, X } from "lucide-react";
import type { JokerView } from "@croco/game-engine/games/joker";
import type { SeatInfo } from "@croco/shared/client";
import { useT } from "../i18n";
import { Avatar } from "../components/ui";
import { useSeatName } from "./common";
import { buildSheet, type SheetCell, type SheetSet } from "./jokerSheet";
import { bidLabel, dealPoints, sheetTotal, signedPoints } from "./ui/labels";
import "./jokerSheet.css";
import "./jokerTeams.css";

/*
 * The Joker score sheet (ოქმი), drawn as the paper sheet players keep beside the table. A deal's
 * cell shows the points as written (300, 30, −500) with the declaration in its corner; every sum —
 * pulka subtotals, totals — counts in hundreds (3.0, 0.3, −5.0). Deals erased by another
 * player's premia are struck through, and the deal a premia repeated carries a star.
 */

const ROMAN = ["I", "II", "III", "IV"];

function SeatAvatar({ seats, seat, size }: { seats: SeatInfo[]; seat: number; size: number }) {
  const s = seats[seat];
  if (s?.occupant === "human") return <Avatar id={s.user?.avatar} size={size} />;
  return (
    <span className="sc-bot" style={{ width: size, height: size }} aria-hidden="true">
      {(s?.botName ?? String(seat + 1)).replace("#", "")}
    </span>
  );
}

function setTitle(t: ReturnType<typeof useT>, set: SheetSet): string {
  const first = set.cards[0]!;
  const last = set.cards[set.cards.length - 1]!;
  const shape = first === last ? `${set.cards.length} × ${first}` : `${first} → ${last}`;
  return `${t("joker.set", { n: ROMAN[set.index] ?? set.index + 1 })} · ${shape}`;
}

type CellState = "made" | "miss" | "khishti" | "current" | "upcoming";

function cellState(cell: SheetCell, status: "done" | "current" | "upcoming"): CellState {
  if (status !== "done") return status;
  if (cell.points !== null && cell.points < 0) return "khishti";
  return cell.made ? "made" : "miss";
}

/** Hover / screen-reader text: declaration, tricks taken, points and what happened to them. */
function cellTitle(t: ReturnType<typeof useT>, cell: SheetCell): string {
  const parts = [`${t("joker.bid")} ${bidLabel(t, cell.bid)}`];
  if (cell.tricks !== null) parts.push(`${t("joker.tricks")} ${cell.tricks}`);
  if (cell.points !== null) parts.push(dealPoints(cell.points));
  if (cell.premia) parts.push(t("table.bonus"));
  if (cell.erased) parts.push(t("table.erased"));
  return parts.join(" · ");
}

/** One deal of one player: points as written, the declaration in the corner. */
function DealCell({ cell, status }: { cell: SheetCell; status: "done" | "current" | "upcoming" }) {
  const t = useT();
  const state = cellState(cell, status);
  if (state === "upcoming") return <td className="ok-cell" data-state="upcoming" />;
  if (state === "current") {
    return (
      <td className="ok-cell" data-state="current" title={cellTitle(t, cell)}>
        <span className="ok-bid" data-pass={cell.bid === 0 ? "true" : "false"}>
          {cell.bid === null ? "·" : bidLabel(t, cell.bid)}
        </span>
        <span className="ok-pts ok-pencil">{cell.tricks === null ? "" : cell.tricks}</span>
      </td>
    );
  }
  return (
    <td className="ok-cell" data-state={state} data-erased={cell.erased ? "true" : "false"} title={cellTitle(t, cell)}>
      <span className="ok-bid" data-pass={cell.bid === 0 ? "true" : "false"}>
        {bidLabel(t, cell.bid)}
      </span>
      <span className="ok-pts">
        {cell.premia && <Star size={11} className="ok-star" aria-hidden="true" />}
        {dealPoints(cell.points ?? 0)}
      </span>
    </td>
  );
}

/** A pocket-sheet cell pair: the declaration (pass as —) and the points as written. */
function PocketCells({ cell, status }: { cell: SheetCell; status: "done" | "current" | "upcoming" }) {
  const t = useT();
  const state = cellState(cell, status);
  const bid = cell.bid === null ? "" : cell.bid === 0 ? "—" : String(cell.bid);
  return (
    <>
      <td className="jsh-bid" data-state={state}>
        {state === "upcoming" ? "" : bid}
      </td>
      <td className="jsh-pts" data-state={state} data-erased={cell.erased ? "true" : "false"} title={status === "done" ? cellTitle(t, cell) : undefined}>
        {status === "done" && (
          <>
            {cell.premia && <Star size={9} className="ok-star" aria-hidden="true" />}
            {dealPoints(cell.points ?? 0)}
          </>
        )}
      </td>
    </>
  );
}

/** The paper sheet in miniature: the given pulkas, a Σ line under each, the totals at the foot. */
function PocketSheet({ sets, view, seats, mySeat, totals, leaders }: { sets: SheetSet[]; view: JokerView; seats: SeatInfo[]; mySeat: number | null; totals: number[]; leaders: number[] }) {
  const name = useSeatName(seats);
  return (
    <table className="jsh-table">
      <colgroup>
        <col className="jsh-col-n" />
        {[0, 1, 2, 3].map((s) => (
          <Fragment key={s}>
            <col className="jsh-col-bid" />
            <col className="jsh-col-pts" />
          </Fragment>
        ))}
      </colgroup>
      <thead>
        <tr>
          <th />
          {[0, 1, 2, 3].map((s) => (
            <th key={s} colSpan={2} className="jsh-name" data-you={s === mySeat ? "true" : "false"} data-team={view.teams ? view.teams[s] : undefined}>
              <span>{name(s)}</span>
            </th>
          ))}
        </tr>
      </thead>
      {sets.map((set) => (
        <tbody key={set.index} data-active={set.active ? "true" : "false"}>
          {set.rows.map((r) => (
            <tr key={r.hand} data-status={r.status}>
              <th scope="row" className="jsh-n">
                {r.cards}
              </th>
              {r.cells.map((c, s) => (
                <PocketCells key={s} cell={c} status={r.status} />
              ))}
            </tr>
          ))}
          <tr className="jsh-sum">
            <th scope="row" className="jsh-n">
              Σ
            </th>
            {set.subtotal.map((v, s) => (
              <td key={s} colSpan={2} data-sign={v < 0 ? "minus" : "plus"}>
                {set.complete ? sheetTotal(v) : ""}
              </td>
            ))}
          </tr>
        </tbody>
      ))}
      <tfoot>
        <tr>
          <th />
          {totals.map((v, s) => (
            <td key={s} colSpan={2} data-sign={v < 0 ? "minus" : "plus"} data-leader={leaders.includes(s) ? "true" : "false"}>
              {sheetTotal(v)}
            </td>
          ))}
        </tr>
      </tfoot>
    </table>
  );
}

/**
 * Compact score panel shown during play: the current pulka as on the paper sheet (cards per deal,
 * each player's declaration and points) and the totals in hundreds. Hovering or focusing it shows
 * the whole sheet over the table; a click or Enter opens the full sheet.
 */
export function CompactScoreboard({ view, seats, mySeat, onOpen }: { view: JokerView; seats: SeatInfo[]; mySeat: number | null; onOpen(): void }) {
  const t = useT();
  const sheet = buildSheet(view);
  const current = sheet.sets.find((s) => s.active) ?? sheet.sets.find((s) => !s.complete) ?? sheet.sets[sheet.sets.length - 1]!;
  const anchor = useRef<HTMLDivElement>(null);
  const peekRef = useRef<HTMLDivElement>(null);
  const [peek, setPeek] = useState<{ top: number; left: number; width: number } | null>(null);

  const show = () => {
    const r = anchor.current?.getBoundingClientRect();
    if (!r) return;
    // Bigger than the small sheet, its right edge on the small sheet's: it opens over the table.
    const width = Math.min(Math.max(r.width, 380), window.innerWidth - 16);
    setPeek({ top: r.top, left: Math.max(8, r.right - width), width });
  };
  const hide = () => setPeek(null);

  // Keep the whole sheet on screen: it opens over the small one and moves up when it would run off.
  useLayoutEffect(() => {
    const el = peekRef.current;
    if (!el || !peek) return;
    const room = window.innerHeight - 8;
    if (peek.top + el.offsetHeight > room) el.style.top = `${Math.max(8, room - el.offsetHeight)}px`;
  }, [peek]);

  useEffect(() => {
    if (!peek) return;
    window.addEventListener("scroll", hide, { capture: true, passive: true });
    window.addEventListener("resize", hide);
    return () => {
      window.removeEventListener("scroll", hide, { capture: true });
      window.removeEventListener("resize", hide);
    };
  }, [peek]);

  return (
    <>
      <div
        ref={anchor}
        className="jsh"
        role="button"
        tabIndex={0}
        aria-label={`${t("joker.sheet")} · ${t("table.fullSheet")}`}
        title={t("table.fullSheet")}
        onClick={onOpen}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onOpen();
          }
        }}
        onPointerEnter={(e) => e.pointerType === "mouse" && show()}
        onPointerLeave={hide}
        onFocus={show}
        onBlur={hide}
      >
        <PocketSheet sets={[current]} view={view} seats={seats} mySeat={mySeat} totals={sheet.totals} leaders={sheet.leaders} />
      </div>
      {peek &&
        createPortal(
          <div ref={peekRef} className="jsh jsh-peek" aria-hidden="true" style={{ top: peek.top, left: peek.left, width: peek.width }}>
            <PocketSheet sets={sheet.sets} view={view} seats={seats} mySeat={mySeat} totals={sheet.totals} leaders={sheet.leaders} />
          </div>,
          document.body,
        )}
    </>
  );
}

/** Full score sheet: every pulka and deal, sticky player header and totals footer. */
export function FullScoreboard({ open, onClose, view, seats, mySeat }: { open: boolean; onClose(): void; view: JokerView; seats: SeatInfo[]; mySeat: number | null }) {
  const t = useT();
  const name = useSeatName(seats);
  const ref = useRef<HTMLDivElement>(null);
  const currentRow = useRef<HTMLTableRowElement>(null);

  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>("button")?.focus();
    currentRow.current?.scrollIntoView({ block: "center" });
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      prev?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;
  const sheet = buildSheet(view);
  // Only what has been played: pulkas and deals still to come stay off the sheet.
  const sets = sheet.sets.filter((set) => set.rows.some((r) => r.status !== "upcoming"));

  return (
    <div className="ok-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} className="ok" role="dialog" aria-modal="true" aria-label={t("joker.sheet")}>
        <div className="ok-head">
          <div className="min-w-0">
            <h2 className="ok-title">{t("joker.sheet")}</h2>
            <p className="ok-sub">
              {t(`joker.rulesets.${view.ruleset}`)}
              {view.teams ? ` · ${t("gx.joker.pairsShort")}` : ""} · {view.phase === "over" ? t("game.finished") : t("game.hand", { n: `${view.handNumber}/${view.totalHands}` })}
            </p>
          </div>
          <button type="button" className="ok-close" onClick={onClose} aria-label="close">
            <X size={16} />
          </button>
        </div>
        <div className="ok-scroll">
          <table className="ok-table">
            <thead>
              <tr>
                <th scope="col" className="ok-corner" aria-label={t("table.deal")}>
                  <span className="ok-corner-long">{t("table.deal")}</span>
                  <span className="ok-corner-short" aria-hidden="true">
                    #
                  </span>
                </th>
                {[0, 1, 2, 3].map((s) => (
                  <th key={s} scope="col" className="ok-player" data-you={s === mySeat ? "true" : "false"} data-team={view.teams ? view.teams[s] : undefined}>
                    <span className="ok-player-in">
                      <SeatAvatar seats={seats} seat={s} size={28} />
                      <span className="ok-player-name">
                        <span className="truncate">{name(s)}</span>
                        {view.teams && <span className="sr-only">{t(`gx.joker.teams.${view.teams[s]}`)}</span>}
                        {sheet.leaders.includes(s) && (
                          <span className="ok-place" aria-label={t("table.leader")}>
                            <Crown size={11} />
                          </span>
                        )}
                      </span>
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            {sets.map((set) => {
              const anyDone = set.rows.some((r) => r.status === "done");
              const played = set.rows.filter((r) => r.status !== "upcoming");
              const adjusted = set.premia.some((v) => v > 0) || set.erased.some((v) => v > 0);
              return (
                <tbody key={set.index} data-active={set.active ? "true" : "false"}>
                  <tr className="ok-set-row">
                    <th colSpan={5} scope="rowgroup">
                      {setTitle(t, set)}
                    </th>
                  </tr>
                  {played.map((r) => (
                    <tr key={r.hand} data-status={r.status} ref={r.status === "current" ? currentRow : undefined}>
                      <th scope="row" className="ok-hand" title={t("table.cardsShort", { n: r.cards })}>
                        <b>{r.hand}</b>
                      </th>
                      {r.cells.map((c, s) => (
                        <DealCell key={s} cell={c} status={r.status} />
                      ))}
                    </tr>
                  ))}
                  {adjusted && (
                    <tr className="ok-adj-row">
                      <th scope="row">{t("table.adjustments")}</th>
                      {[0, 1, 2, 3].map((s) => (
                        <td key={s}>
                          {set.premia[s]! > 0 && (
                            <span className="ok-adj" data-kind="premia">
                              <Star size={11} aria-hidden="true" /> {signedPoints(set.premia[s]!)}
                            </span>
                          )}
                          {set.erased[s]! > 0 && (
                            <span className="ok-adj" data-kind="erase" title={t("table.erased")}>
                              {signedPoints(-set.erased[s]!)}
                            </span>
                          )}
                        </td>
                      ))}
                    </tr>
                  )}
                  <tr className="ok-sub-row">
                    <th scope="row">{t("table.setTotal")}</th>
                    {set.subtotal.map((v, s) => (
                      <td key={s} data-sign={v < 0 ? "minus" : "plus"}>
                        {anyDone ? sheetTotal(v) : "—"}
                      </td>
                    ))}
                  </tr>
                </tbody>
              );
            })}
            <tfoot>
              <tr>
                <th scope="row">{t("joker.total")}</th>
                {sheet.totals.map((v, s) => (
                  <td key={s} data-leader={sheet.leaders.includes(s) ? "true" : "false"} data-sign={v < 0 ? "minus" : "plus"}>
                    {sheetTotal(v)}
                  </td>
                ))}
              </tr>
              {sheet.teams && view.teams && (
                <tr className="ok-team-row">
                  <th scope="row">{t("gx.joker.teamScore")}</th>
                  {[0, 1, 2, 3].map((s) => {
                    const team = view.teams![s]!;
                    const v = sheet.teams!.totals[team]!;
                    return (
                      <td key={s} data-team={team} data-leader={sheet.teams!.leader === team ? "true" : "false"} data-sign={v < 0 ? "minus" : "plus"} title={t(`gx.joker.teams.${team}`)}>
                        {sheetTotal(v)}
                      </td>
                    );
                  })}
                </tr>
              )}
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  );
}

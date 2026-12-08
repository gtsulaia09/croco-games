/**
 * End of the match: who won and why (Victory / Defeat for the viewer), every player unmasked with
 * their role and fate, the eliminations in order, a few numbers per player, and the full record
 * of nights and votes folded underneath. Built from the final view only (the server reveals
 * everything once the match is over). Shown on the board at the end and, after the room closes,
 * on the room page.
 */
import "./text";
import type { ReactNode } from "react";
import { Bot, ChevronDown, Clock, Moon, Skull, Sun, Trophy, Users } from "lucide-react";
import type { MafiaView, RoleId } from "@corpo/game-engine/games/mafia";
import { ROLES } from "@corpo/game-engine/games/mafia";
import type { SeatInfo } from "@corpo/shared/client";
import { Avatar } from "../../components/ui";
import { useT } from "../../i18n";
import { useSeatName } from "../common";
import { factionOf, formatDuration, logText, RoleIcon, RoleSeal, sideText } from "./common";
import "../mafia.css";

export function MafiaSummary({ view, seats, mySeat }: { view: MafiaView; seats: SeatInfo[]; mySeat: number | null }) {
  const t = useT();
  const name = useSeatName(seats);
  const result = view.result;
  const summary = view.summary;
  if (!result || !summary) return null;
  const winners = new Set(result.winners);
  const deathOf = new Map(summary.history.deaths.map((d) => [d.seat, d]));
  const roleName = (r: string) => t(`mafia.role.${r}.name`);

  const outcome = result.draw ? "draw" : mySeat === null ? "watch" : winners.has(mySeat) ? "win" : "lose";
  const side = result.sides[0];
  const sideFaction = side === "town" || side === "mafia" || side === "triad" ? side : side && ROLES[side] ? factionOf(side as RoleId) : null;
  const sideRole = side && ROLES[side] ? (side as RoleId) : null;
  const headline = result.draw ? t("mafia.board.draw") : result.sides.length ? t("mafia.ui.wins", { side: result.sides.map((s) => sideText(s, t)).join(" · ") }) : t("mafia.board.nobodyWon");

  // Numbers per player.
  const votesAgainst = new Map<number, number>();
  const acts = new Map<number, number>();
  for (const v of summary.history.votes) for (const [seat, n] of Object.entries(v.tallies)) votesAgainst.set(Number(seat), (votesAgainst.get(Number(seat)) ?? 0) + n);
  for (const n of summary.history.nights) for (const a of n.acts) if (!a.blocked) acts.set(a.seat, (acts.get(a.seat) ?? 0) + 1);
  const days = Math.max(view.day, ...summary.history.deaths.map((d) => d.day), 0);

  const fate = (seat: number) => {
    const death = deathOf.get(seat);
    if (!death) return t("mafia.board.survived");
    return death.when === "night" ? t("mafia.board.diedAtNight", { night: death.day, cause: t(`mafia.cause.${death.cause}`) }) : t("mafia.board.diedOn", { day: death.day, cause: t(`mafia.cause.${death.cause}`) });
  };

  return (
    <section className="mf-root mf-results" aria-labelledby="mf-summary-title">
      <header className="mf-results-hero" data-outcome={outcome} data-faction={sideFaction ?? undefined}>
        <RoleSeal role={sideRole} faction={sideFaction} size={112} className="mf-results-seal" />
        <div className="mf-results-copy">
          <p className="mf-results-outcome">{t(`mafia.ui.outcome.${outcome}`)}</p>
          <h2 id="mf-summary-title">{headline}</h2>
          <p className="mf-results-reason">{t(`mafia.reason.${result.reason}`)}</p>
          <dl className="mf-results-facts">
            <Fact icon={<Clock size={14} />} label={t("mafia.ui.duration")} value={formatDuration(summary.durationMs)} />
            <Fact icon={<Sun size={14} />} label={t("mafia.ui.days")} value={String(days)} />
            <Fact icon={<Skull size={14} />} label={t("mafia.board.deaths")} value={String(summary.history.deaths.length)} />
            <Fact icon={<Users size={14} />} label={t("mafia.board.winners")} value={String(result.winners.length)} />
          </dl>
        </div>
      </header>

      <section className="mf-results-sec" aria-labelledby="mf-unmasked">
        <h3 id="mf-unmasked" className="mf-sec-title">
          {t("mafia.ui.unmasked")}
        </h3>
        <ul className="mf-unmasked">
          {summary.roles.map((r, seat) => {
            const info = seats[seat];
            const won = winners.has(seat);
            const dead = deathOf.has(seat);
            return (
              <li key={seat} data-faction={factionOf(r)} data-win={won ? "true" : undefined} data-dead={dead ? "true" : undefined} data-me={seat === mySeat ? "true" : undefined} style={{ animationDelay: `${Math.min(seat, 15) * 45}ms` }}>
                <span className="mf-unmasked-who">
                  {info?.occupant === "bot" ? (
                    <span className="mf-seat-bot mf-unmasked-bot">
                      <Bot size={16} aria-hidden="true" />
                    </span>
                  ) : (
                    <Avatar id={info?.user?.avatar} size={36} title={name(seat)} />
                  )}
                  <span className="min-w-0">
                    <b className="mf-unmasked-name">
                      <span className="mf-unmasked-no">{String(seat + 1).padStart(2, "0")}</span> {name(seat)}
                    </b>
                    <span className="mf-unmasked-fate">{fate(seat)}</span>
                  </span>
                  {won && <Trophy size={15} className="mf-unmasked-trophy" aria-label={t("mafia.board.winners")} />}
                </span>
                <span className="mf-unmasked-role">
                  <RoleSeal role={r} size={30} />
                  <span>
                    <b>{roleName(r)}</b>
                    <span>{t(`mafia.faction.${factionOf(r)}`)}</span>
                  </span>
                </span>
              </li>
            );
          })}
        </ul>
      </section>

      <div className="mf-results-cols">
        <section className="mf-results-sec" aria-labelledby="mf-timeline">
          <h3 id="mf-timeline" className="mf-sec-title">
            {t("mafia.ui.timeline")}
          </h3>
          {summary.history.deaths.length === 0 ? (
            <p className="mf-empty">{t("mafia.ui.noDeathsMatch")}</p>
          ) : (
            <ol className="mf-timeline">
              {summary.history.deaths.map((d, i) => (
                <li key={`${d.seat}-${i}`} data-when={d.when}>
                  <span className="mf-timeline-when">
                    {d.when === "night" ? <Moon size={13} aria-hidden="true" /> : <Sun size={13} aria-hidden="true" />}
                    {d.when === "night" ? t("mafia.board.night", { n: d.day }) : t("mafia.board.day", { n: d.day })}
                  </span>
                  <span className="mf-timeline-what" data-faction={factionOf(summary.roles[d.seat]!)}>
                    <b>{name(d.seat)}</b>
                    <span className="mf-timeline-role">
                      <RoleIcon role={summary.roles[d.seat]!} size={12} /> {roleName(summary.roles[d.seat]!)}
                    </span>
                    <span className="mf-timeline-cause">{t(`mafia.cause.${d.cause}`)}</span>
                  </span>
                </li>
              ))}
            </ol>
          )}
        </section>

        <section className="mf-results-sec" aria-labelledby="mf-stats">
          <h3 id="mf-stats" className="mf-sec-title">
            {t("mafia.ui.stats")}
          </h3>
          <div className="mf-table-scroll">
            <table className="mf-stats">
              <thead>
                <tr>
                  <th scope="col">{t("mafia.board.player")}</th>
                  <th scope="col" className="num">{t("mafia.ui.statVotes")}</th>
                  <th scope="col" className="num">{t("mafia.ui.statActs")}</th>
                  <th scope="col">{t("mafia.board.fate")}</th>
                </tr>
              </thead>
              <tbody>
                {summary.roles.map((r, seat) => (
                  <tr key={seat} data-me={seat === mySeat ? "true" : undefined} data-faction={factionOf(r)}>
                    <th scope="row">
                      <span className="mf-stats-who">
                        <RoleIcon role={r} size={12} /> {name(seat)}
                      </span>
                    </th>
                    <td className="num">{votesAgainst.get(seat) ?? 0}</td>
                    <td className="num">{acts.get(seat) ?? 0}</td>
                    <td>{deathOf.has(seat) ? <span className="text-muted">{deathOf.get(seat)!.when === "night" ? t("mafia.board.night", { n: deathOf.get(seat)!.day }) : t("mafia.board.day", { n: deathOf.get(seat)!.day })}</span> : <span className="mf-alive">{t("mafia.board.survived")}</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <details className="mf-fold">
        <summary>
          <Moon size={15} aria-hidden="true" /> {t("mafia.ui.nightByNight")} <ChevronDown size={15} aria-hidden="true" className="mf-fold-chev" />
        </summary>
        <ol className="mf-history">
          {summary.history.nights.map((n) => (
            <li key={n.night}>
              <b className="mf-history-when">{t("mafia.board.nightActs", { night: n.night + 1 })}</b>
              {n.acts.length === 0 ? (
                <span className="text-muted">{t("mafia.board.noActs")}</span>
              ) : (
                <ul>
                  {n.acts.map((a, i) => (
                    <li key={i} data-blocked={a.blocked ? "true" : undefined} data-faction={factionOf(a.role)}>
                      <RoleIcon role={a.role} size={12} />
                      <span>
                        <b>{name(a.seat)}</b> ({roleName(a.role)}) · {t(`mafia.ability.${a.ability}`)} → {a.targets.map(name).join(", ")}
                        {a.blocked && <em> · {t("mafia.board.blocked")}</em>}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ol>
      </details>

      <details className="mf-fold">
        <summary>
          <Trophy size={15} aria-hidden="true" /> {t("mafia.board.votes")} <ChevronDown size={15} aria-hidden="true" className="mf-fold-chev" />
        </summary>
        <ol className="mf-history">
          {/* Every ballot, secret ones included: the match is over. */}
          {summary.history.votes.map((v, i) => (
            <li key={i}>
              <b className="mf-history-when">{t("mafia.board.day", { n: v.day })}</b>
              <span>{logText({ kind: "vote", day: v.day, round: v.round, tallies: v.tallies, executed: v.executed, tie: false, ballots: null }, t, name)}</span>
              <span className="mf-history-ballots">
                {Object.entries(v.ballots)
                  .map(([voter, c]) => `${name(Number(voter))} → ${c === null ? "—" : name(c)}`)
                  .join(", ")}
              </span>
            </li>
          ))}
        </ol>
      </details>
    </section>
  );
}

function Fact({ icon, label, value }: { icon: ReactNode; label: string; value: string }) {
  return (
    <div>
      <dt>
        <span aria-hidden="true">{icon}</span> {label}
      </dt>
      <dd>{value}</dd>
    </div>
  );
}

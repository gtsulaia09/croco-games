import { useId, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { Bot, Crown, Play, Users } from "lucide-react";
import type { GameLeaderDto } from "@croco/shared/client";
import { useT } from "../../i18n";
import { UserName } from "../ui";

export interface LobbyMode {
  /** Mode name, e.g. "Standard" or "Five cards". */
  label: string;
  /** Online rooms for this mode (signed-in players). Modes that are only rule options share one rooms page. */
  playTo?: string;
  /** Local practice against bots, opened on this mode. */
  practiceTo: string;
}

/**
 * One game in the directory, drawn as a small table: the game's felt in a walnut rim, its name,
 * who plays it, and two ways to sit down. A game with several modes shows them as a radio group;
 * the buttons follow the chosen mode, so every tile has the same two actions in the same place.
 */
export function GameLobbyCard({
  title,
  players,
  description,
  art,
  modes,
  leader,
  featured = false,
}: {
  title: string;
  players: string;
  description: string;
  art: ReactNode;
  modes: LobbyMode[];
  leader?: GameLeaderDto | undefined;
  featured?: boolean;
}) {
  const t = useT();
  const group = useId();
  const [chosen, setChosen] = useState(0);
  const mode = modes[chosen] ?? modes[0]!;
  const forMode = modes.length > 1 ? `${title}, ${mode.label}` : title;

  return (
    <li className="table-tile" data-featured={featured ? "true" : undefined}>
      <div className="table-tile-top">{art}</div>
      <div className="table-tile-body">
        <div className="table-tile-head">
          <h3 className="table-tile-name type-display">{title}</h3>
          <span className="table-tile-players">
            <Users size={14} aria-hidden="true" /> {players}
          </span>
        </div>
        <p className="table-tile-desc">{description}</p>

        {leader?.leader && (
          <p className="table-tile-leader">
            <Crown size={14} className="text-gold shrink-0" aria-hidden="true" />
            <span className="shrink-0">{t("lobby.leaderTitle")}</span>
            <UserName user={leader.leader.user} className="font-semibold text-text min-w-0" />
            <b className="tabular-nums">{leader.leader.rating.toLocaleString()}</b>
          </p>
        )}

        {modes.length > 1 && (
          <fieldset className="mode-picker">
            <legend className="sr-only">{t("lobby.modes")}</legend>
            {modes.map((m, i) => (
              <label key={m.label} className="mode-option">
                <input type="radio" name={group} checked={i === chosen} onChange={() => setChosen(i)} />
                {m.label}
              </label>
            ))}
          </fieldset>
        )}

        <div className="table-tile-actions">
          {mode.playTo && (
            <Link to={mode.playTo} className="btn-primary" aria-label={`${t("lobby.playOnline")} — ${forMode}`}>
              <Play size={13} className="fill-current" aria-hidden="true" /> {t("lobby.playOnline")}
            </Link>
          )}
          <Link to={mode.practiceTo} className={mode.playTo ? "btn-secondary" : "btn-primary"} aria-label={`${t("lobby.practice")} — ${forMode}`}>
            <Bot size={16} aria-hidden="true" /> {t("lobby.practice")}
          </Link>
        </div>
      </div>
    </li>
  );
}

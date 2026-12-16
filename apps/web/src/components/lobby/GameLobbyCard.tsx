import type { ReactNode } from "react";
import { Link } from "react-router";
import { BookOpen, ChevronDown, Crown, Dumbbell, Play } from "lucide-react";
import type { GameLeaderDto } from "@corpo/shared/client";
import { useT } from "../../i18n";
import { UserName } from "../ui";

export interface LobbyMode {
  /** Mode name, e.g. "Standard · 24 deals". */
  label: string;
  /** Short player / format note. */
  note?: string;
  /** Online rooms for this mode (signed-in players). */
  playTo?: string;
  /** Local practice against bots. */
  practiceTo: string;
}

/**
 * One game tile: the felt, the name, a one-line format, a short description and the two things
 * most people want (play the default mode, or practise it). Further modes stay folded in a
 * disclosure until asked for, so the grid reads as nine choices rather than twenty buttons.
 */
export function GameLobbyCard({
  title,
  tag,
  description,
  art,
  modes,
  leader,
  rulesTo,
}: {
  title: string;
  tag: string;
  description: string;
  art: ReactNode;
  modes: LobbyMode[];
  leader?: GameLeaderDto | undefined;
  /** The game's "How to play" page. */
  rulesTo?: string;
}) {
  const t = useT();
  const [main, ...rest] = modes;
  return (
    <li className="game-tile">
      <div className="game-tile-art">{art}</div>
      <div className="game-tile-body">
        <h3 className="game-tile-title">{title}</h3>
        <p className="game-tile-tag">{tag}</p>
        <p className="game-tile-desc">{description}</p>
        {leader?.leader && (
          <p className="game-tile-leader">
            <Crown size={13} className="text-gold shrink-0" aria-hidden="true" />
            <span className="text-muted">{t("lobby.leaderTitle")}</span>
            <UserName user={leader.leader.user} className="font-semibold text-text min-w-0" />
            <b className="font-mono">{leader.leader.rating.toLocaleString()}</b>
          </p>
        )}
      </div>
      {main && (
        <div className="game-tile-actions">
          {main.playTo ? (
            <Link to={main.playTo} className="btn-primary btn-sm" aria-label={`${t("lobby.play")}: ${title}`}>
              <Play size={11} className="fill-current" aria-hidden="true" /> {t("lobby.play")}
            </Link>
          ) : null}
          <Link
            to={main.practiceTo}
            className={main.playTo ? "btn-secondary btn-sm" : "btn-primary btn-sm"}
            aria-label={`${t("lobby.practice")}: ${title} · ${main.label}`}
          >
            <Dumbbell size={14} aria-hidden="true" /> {t("lobby.practiceShort")}
          </Link>
          {rulesTo && (
            <Link to={rulesTo} className="game-tile-rules" aria-label={`${t("lobby.rules")}: ${title}`}>
              <BookOpen size={14} aria-hidden="true" /> {t("lobby.rules")}
            </Link>
          )}
        </div>
      )}
      {rest.length > 0 && (
        <details className="game-tile-more">
          <summary>
            <span>{t("lobby.allModes", { n: modes.length })}</span>
            <ChevronDown size={16} aria-hidden="true" className="game-tile-chevron" />
          </summary>
          <div className="lobby-modes">
            {modes.map((m) => (
              <ModeRow key={m.label} mode={m} />
            ))}
          </div>
        </details>
      )}
    </li>
  );
}

function ModeRow({ mode: m }: { mode: LobbyMode }) {
  const t = useT();
  return (
    <div className="lobby-mode">
      <div className="min-w-0">
        <div className="lobby-mode-name">{m.label}</div>
        {m.note && <div className="lobby-mode-note">{m.note}</div>}
      </div>
      <div className="lobby-mode-actions">
        {m.playTo && (
          <Link to={m.playTo} className="btn-secondary btn-sm" aria-label={`${t("lobby.play")}: ${m.label}`}>
            {t("lobby.play")}
          </Link>
        )}
        <Link to={m.practiceTo} className="btn-ghost btn-sm" aria-label={`${t("lobby.practice")}: ${m.label}`}>
          {t("lobby.practiceShort")}
        </Link>
      </div>
    </div>
  );
}

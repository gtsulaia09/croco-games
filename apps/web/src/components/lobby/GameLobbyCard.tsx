import type { ReactNode } from "react";
import { Link } from "react-router";
import { BookOpen, Crown, Dumbbell, Play } from "lucide-react";
import type { GameLeaderDto } from "@corpo/shared/client";
import { useT } from "../../i18n";
import { SuitIcon, UserName } from "../ui";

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
 * One entry of the game index: a corner index (rank over suit, like the corner of a card), the
 * game's felt with real cards, its name and description, the leader, and one row per mode.
 * The corner index and the art are decorative; the game name is the entry's heading.
 */
export function GameLobbyCard({
  index,
  suit,
  title,
  tag,
  description,
  art,
  modes,
  leader,
  rulesTo,
}: {
  index: string;
  suit: "H" | "D" | "C" | "S";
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
  return (
    <li className="deck-entry" data-suit={suit}>
      <div className="deck-cindex" aria-hidden="true">
        <span className="deck-cindex-rank">{index}</span>
        <SuitIcon suit={suit} size={18} />
      </div>
      <div className="deck-art">{art}</div>
      <div className="deck-body">
        <h3 className="deck-title">{title}</h3>
        <p className="deck-tag">{tag}</p>
        <p className="deck-desc">{description}</p>
        {rulesTo && (
          <Link to={rulesTo} className="deck-rules" aria-label={`${t("lobby.rules")}: ${title}`}>
            <BookOpen size={13} aria-hidden="true" /> {t("lobby.rules")}
          </Link>
        )}
        {leader?.leader && (
          <p className="deck-leader">
            <Crown size={13} className="text-gold shrink-0" aria-hidden="true" />
            <span className="text-muted">{t("lobby.leaderTitle")}</span>
            <UserName user={leader.leader.user} className="font-semibold text-text min-w-0" />
            <b className="tabular-nums">{leader.leader.rating.toLocaleString()}</b>
          </p>
        )}
      </div>
      <div className="deck-modes lobby-modes">
        {modes.map((m) => (
          <ModeRow key={m.label} mode={m} />
        ))}
      </div>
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
          <Link to={m.playTo} className="btn-secondary btn-sm mode-play" aria-label={`${t("lobby.play")} · ${m.label}`}>
            <Play size={11} className="fill-current" /> {t("lobby.play")}
          </Link>
        )}
        <Link
          to={m.practiceTo}
          className={m.playTo ? "btn-ghost btn-sm px-2.5" : "btn-secondary btn-sm mode-play"}
          aria-label={`${t("lobby.practice")} · ${m.label}`}
          title={t("lobby.practice")}
        >
          {m.playTo ? (
            <>
              <Dumbbell size={14} />
              <span className="hidden sm:inline">{t("lobby.practiceShort")}</span>
            </>
          ) : (
            <>
              <Play size={11} className="fill-current" /> {t("lobby.practiceShort")}
            </>
          )}
        </Link>
      </div>
    </div>
  );
}

import { useId, type ReactNode } from "react";
import { Link } from "react-router";
import { X } from "lucide-react";
import { useT } from "../../i18n";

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
 * One game tile. The whole tile is a single way in (the game's tables, or practice when there
 * are no online tables), so the grid reads as nine choices, not nine rows of buttons.
 *
 * Everything else is one quiet line under it: practice, the rules, and — only for games with
 * more than one mode — a "Modes" button that opens the full list in a popover (top layer, light
 * dismiss and Esc for free, no JavaScript state).
 */
export function GameLobbyCard({
  title,
  tag,
  art,
  modes,
  rulesTo,
}: {
  title: string;
  tag: string;
  art: ReactNode;
  modes: LobbyMode[];
  /** The game's "How to play" page. */
  rulesTo?: string;
}) {
  const t = useT();
  const popId = `modes-${useId().replace(/:/g, "")}`;
  const main = modes[0];
  if (!main) return null;
  const primary = main.playTo ?? main.practiceTo;
  return (
    <li className="game-tile">
      <Link to={primary} className="game-tile-main" aria-label={`${main.playTo ? t("lobby.play") : t("lobby.practice")}: ${title}`}>
        <div className="game-tile-art">{art}</div>
        <div className="game-tile-body">
          <h3 className="game-tile-title">{title}</h3>
          <p className="game-tile-tag">{tag}</p>
        </div>
      </Link>
      <div className="game-tile-foot">
        {main.playTo && (
          <Link to={main.practiceTo} className="game-tile-link" aria-label={`${t("lobby.practice")}: ${title}`}>
            {t("lobby.practiceShort")}
          </Link>
        )}
        {rulesTo && (
          <Link to={rulesTo} className="game-tile-link" aria-label={`${t("lobby.rules")}: ${title}`}>
            {t("lobby.rules")}
          </Link>
        )}
        {modes.length > 1 && (
          <>
            <button type="button" className="game-tile-link game-tile-modes" popoverTarget={popId}>
              {t("lobby.allModes", { n: modes.length })}
            </button>
            <div id={popId} popover="auto" className="modes-pop" role="dialog" aria-label={title}>
              <div className="modes-pop-head">
                <h4>{title}</h4>
                <button type="button" className="btn-ghost btn-sm size-9 px-0" popoverTarget={popId} popoverTargetAction="hide" aria-label={t("common.close")}>
                  <X size={16} aria-hidden="true" />
                </button>
              </div>
              <div className="lobby-modes">
                {modes.map((m) => (
                  <ModeRow key={m.label} mode={m} />
                ))}
              </div>
            </div>
          </>
        )}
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

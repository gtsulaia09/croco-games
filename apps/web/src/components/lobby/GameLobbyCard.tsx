import type { ReactNode } from "react";
import { Link } from "react-router";
import { Crown, Dumbbell, Play } from "lucide-react";
import type { GameLeaderDto } from "@croco/shared/client";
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
 * Architectural game directory plate: monospaced index header, flat wool-baize tabletop specimen,
 * editorial dossier, top-player ledger strip, and hairline-divided mode rows.
 */
export function GameLobbyCard({
  index,
  title,
  tag,
  description,
  art,
  modes,
  leader,
  featured = false,
}: {
  index: string;
  title: string;
  tag: string;
  description: string;
  art: ReactNode;
  modes: LobbyMode[];
  leader?: GameLeaderDto | undefined;
  featured?: boolean;
}) {
  const t = useT();
  return (
    <li className="lobby-card" data-featured={featured ? "true" : undefined}>
      {featured ? (
        <>
          <div className="lobby-card-art">{art}</div>
          <div className="lobby-card-body">
            <div className="grid gap-2.5">
              <div className="flex items-center justify-between gap-2 font-mono text-[11px] text-muted pb-2 border-b border-line">
                <span className="lobby-card-idx">№ {index}</span>
                <span className="lobby-card-spec">{tag}</span>
              </div>
              <div className="lobby-card-head">
                <h3 className="lobby-card-title">{title}</h3>
              </div>
              <p className="lobby-card-desc">{description}</p>
            </div>

            {leader?.leader && (
              <div className="lobby-leader">
                <Crown size={12} className="text-gold shrink-0" />
                <span className="text-muted">{t("lobby.leaderTitle")}</span>
                <UserName user={leader.leader.user} className="font-semibold text-text min-w-0" />
                <b className="ml-auto tabular-nums">{leader.leader.rating.toLocaleString()}</b>
              </div>
            )}

            <div className="lobby-modes">
              {modes.map((m) => (
                <ModeRow key={m.label} mode={m} />
              ))}
            </div>
          </div>
        </>
      ) : (
        <>
          <div className="lobby-card-meta">
            <span className="lobby-card-idx">{index}</span>
            <span className="lobby-card-spec">{tag}</span>
          </div>
          <div className="lobby-card-art">{art}</div>
          <div className="lobby-card-body">
            <div className="lobby-card-head">
              <h3 className="lobby-card-title">{title}</h3>
            </div>
            <p className="lobby-card-desc">{description}</p>

            {leader?.leader && (
              <div className="lobby-leader">
                <Crown size={12} className="text-gold shrink-0" />
                <span className="text-muted">{t("lobby.leaderTitle")}</span>
                <UserName user={leader.leader.user} className="font-semibold text-text min-w-0" />
                <b className="ml-auto tabular-nums">{leader.leader.rating.toLocaleString()}</b>
              </div>
            )}

            <div className="lobby-modes">
              {modes.map((m) => (
                <ModeRow key={m.label} mode={m} />
              ))}
            </div>
          </div>
        </>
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
      <div className="flex gap-1.5 shrink-0">
        {m.playTo && (
          <Link to={m.playTo} className="btn-primary btn-sm" aria-label={`${t("lobby.play")} · ${m.label}`}>
            <Play size={11} className="fill-current" /> {t("lobby.play")}
          </Link>
        )}
        <Link
          to={m.practiceTo}
          className={m.playTo ? "btn-secondary btn-sm px-2.5" : "btn-primary btn-sm"}
          aria-label={`${t("lobby.practice")} · ${m.label}`}
          title={t("lobby.practice")}
        >
          {m.playTo ? (
            <>
              <Dumbbell size={13} />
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

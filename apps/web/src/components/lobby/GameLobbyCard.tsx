import type { ReactNode } from "react";
import { Link } from "react-router";
import { Crown, Dumbbell, Play, Users } from "lucide-react";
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
 * Salon lobby game card: bespoke table-felt stage, editorial title, optional leader,
 * and integrated mode action rows.
 */
export function GameLobbyCard({
  title,
  tag,
  description,
  art,
  modes,
  leader,
  accent = "gold",
  featured = false,
}: {
  title: string;
  tag: string;
  description: string;
  art: ReactNode;
  modes: LobbyMode[];
  leader?: GameLeaderDto | undefined;
  accent?: "teal" | "gold" | "lime";
  featured?: boolean;
}) {
  const t = useT();
  return (
    <li className="lobby-card" data-accent={accent} data-featured={featured ? "true" : undefined}>
      <div className="lobby-card-art">
        {art}
        <span className="lobby-card-tag">
          <Users size={11} className="text-primary" /> {tag}
        </span>
      </div>
      <div className="lobby-card-body">
        <div className="lobby-card-head">
          <h3 className="lobby-card-title">{title}</h3>
        </div>
        <p className="lobby-card-desc">{description}</p>

        {leader?.leader && (
          <div className="lobby-leader">
            <Crown size={13} className="text-gold shrink-0" />
            <span className="text-muted">{t("lobby.leaderTitle")}</span>
            <UserName user={leader.leader.user} className="font-semibold text-text min-w-0" />
            <b className="ml-auto tabular-nums">{leader.leader.rating.toLocaleString()}</b>
          </div>
        )}

        <div className="lobby-modes">
          {modes.map((m) => (
            <div key={m.label} className="lobby-mode">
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
          ))}
        </div>
      </div>
    </li>
  );
}

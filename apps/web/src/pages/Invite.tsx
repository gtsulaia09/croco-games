import { useEffect, useState, type ReactElement } from "react";
import { useNavigate, useParams } from "react-router";
import { isGameType, type GameType, type PublicUser } from "@corpo/shared/client";
import { get, post } from "../lib/api";
import { useT } from "../i18n";
import { Avatar, ErrorText, Spinner, UserName } from "../components/ui";
import { GAME_THEMES } from "../components/GameArt";
import { BackgammonArt, BuraArt, DominoesArt, DurakArt, UnoArt, JapaneseJokerArt, JokerArt, MafiaArt, PhurtiArt, PokerArt } from "../components/lobby/LobbyArt";

/** A new game type does not compile until it has art here (explicit return type, no default). */
function InviteArt({ game }: { game: GameType }): ReactElement {
  switch (game) {
    case "joker":
      return <JokerArt cw={56} className="w-full h-full" />;
    case "japanese_joker":
      return <JapaneseJokerArt cw={48} className="w-full h-full" />;
    case "bura3":
    case "bura5":
      return <BuraArt cw={52} className="w-full h-full" />;
    case "phurti":
      return <PhurtiArt cw={50} className="w-full h-full" />;
    case "durak":
      return <DurakArt cw={52} className="w-full h-full" />;
    case "uno":
      return <UnoArt cw={48} className="w-full h-full" />;
    case "holdem":
    case "omaha":
      return <PokerArt cw={52} className="w-full h-full" />;
    case "dominoes":
      return <DominoesArt className="w-full h-full" />;
    case "backgammon":
      return <BackgammonArt className="w-full h-full" />;
    case "mafia":
      return <MafiaArt cw={46} className="w-full h-full" />;
  }
}

export default function Invite() {
  const { code = "" } = useParams();
  const t = useT();
  const navigate = useNavigate();
  const [room, setRoom] = useState<{ id: string; name: string; gameType: string; host: PublicUser } | null>(null);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    if (!/^[A-Za-z0-9_-]{22,64}$/.test(code)) {
      setError("not_found");
      return;
    }
    get<{ room: { id: string; name: string; gameType: string; host: PublicUser } }>(`/api/invite-links/${code}`)
      .then((r) => setRoom(r.room))
      .catch(setError);
  }, [code]);

  if (error) return <ErrorText error={error} />;
  if (!room) return <Spinner />;

  const validGame: GameType = isGameType(room.gameType) ? room.gameType : "joker";
  const theme = GAME_THEMES[validGame];

  return (
    <div className="ledger-sheet border-t-2 border-t-primary max-w-md mx-auto mt-8 fade-in">
      <div className="px-4 py-2.5 bg-bg-elevated border-b border-line flex items-center justify-between">
        <span className="text-xs text-muted font-semibold">{t("room.invite")}</span>
        <span className={`chip ${theme.badgeClass}`}>{t(`games.${validGame}.name`)}</span>
      </div>
      <div className="relative h-36 border-b border-line">
        <InviteArt game={validGame} />
      </div>
      <div className="p-6 grid gap-4 text-center">
        <h1 className="text-xl font-bold text-text break-words">{room.name}</h1>
        <div className="inline-flex items-center justify-center gap-2 text-sm text-text-2 bg-surface-3 border border-line rounded-[3px] px-3 py-1.5 mx-auto max-w-full min-w-0">
          <Avatar id={room.host.avatar} size={22} />
          <UserName user={room.host} />
        </div>
        <button
          className="btn-primary h-11 w-full"
          onClick={() =>
            post(`/api/rooms/${room.id}/join`, { inviteCode: code })
              .then(() => navigate(`/room/${room.id}`))
              .catch(setError)
          }
        >
          {t("rooms.join")}
        </button>
      </div>
    </div>
  );
}

import type { GameLeaderDto } from "@croco/shared/client";
import { useT } from "../../i18n";
import { GameLobbyCard } from "./GameLobbyCard";
import { GameArtwork } from "../GameArt";
import { BuraArt, DurakArt, JapaneseJokerArt, JokerArt, PhurtiArt, PokerArt } from "./LobbyArt";

/**
 * Club lobby: Joker as the featured table, then a denser strip of the catalog.
 * `online` adds Play buttons that open the room browser; without a backend only practice is offered.
 */
export function LobbyGrid({ online, leaders = {} }: { online: boolean; leaders?: Record<string, GameLeaderDto> }) {
  const t = useT();
  return (
    <div className="lobby-catalog">
      <ul className="lobby-featured">
        <GameLobbyCard
          featured
          title={t("games.joker.name")}
          tag={t("games.joker.tag")}
          description={t("games.joker.desc")}
          art={<JokerArt />}
          accent="teal"
          leader={leaders["joker"]}
          modes={[
            { label: t("lobby.jokerStandard"), playTo: online ? "/games/joker" : undefined, practiceTo: "/practice/joker" },
            { label: t("lobby.jokerNines"), playTo: online ? "/games/joker" : undefined, practiceTo: "/practice/joker?ruleset=nines" },
          ]}
        />
      </ul>
      <ul className="lobby-strip">
        <GameLobbyCard
          title={t("games.japanese_joker.name")}
          tag={t("games.japanese_joker.tag")}
          description={t("games.japanese_joker.desc")}
          art={<JapaneseJokerArt />}
          accent="lime"
          leader={leaders["japanese_joker"]}
          modes={[{ label: t("lobby.jjTarget"), note: t("lobby.jjTable"), playTo: online ? "/games/japanese_joker" : undefined, practiceTo: "/practice/japanese_joker" }]}
        />
        <GameLobbyCard
          title={t("lobby.buraName")}
          tag={t("lobby.buraTag")}
          description={t("lobby.buraDesc")}
          art={<BuraArt />}
          accent="gold"
          leader={leaders["bura3"] ?? leaders["bura5"]}
          modes={[
            { label: t("lobby.bura3Mode"), note: t("games.bura3.tag"), playTo: online ? "/games/bura3" : undefined, practiceTo: "/practice/bura3" },
            { label: t("lobby.bura5Mode"), note: t("games.bura5.tag"), playTo: online ? "/games/bura5" : undefined, practiceTo: "/practice/bura5" },
          ]}
        />
        <GameLobbyCard
          title={t("games.phurti.name")}
          tag={t("games.phurti.tag")}
          description={t("games.phurti.desc")}
          art={<PhurtiArt />}
          accent="lime"
          leader={leaders["phurti"]}
          modes={[
            { label: t("lobby.phurtiDuel"), playTo: online ? "/games/phurti" : undefined, practiceTo: "/practice/phurti" },
            { label: t("lobby.phurtiTeams"), note: t("lobby.phurtiTeamsNote"), playTo: online ? "/games/phurti" : undefined, practiceTo: "/practice/phurti?players=4" },
          ]}
        />
        <GameLobbyCard
          title={t("games.durak.name")}
          tag={t("games.durak.tag")}
          description={t("games.durak.desc")}
          art={<DurakArt />}
          accent="gold"
          leader={leaders["durak"]}
          modes={[
            { label: t("lobby.durakCombined"), playTo: online ? "/games/durak" : undefined, practiceTo: "/practice/durak" },
            { label: t("lobby.durakClassic"), playTo: online ? "/games/durak" : undefined, practiceTo: "/practice/durak?variant=classic" },
          ]}
        />
        <GameLobbyCard
          title={t("lobby.pokerName")}
          tag={t("lobby.pokerTag")}
          description={t("lobby.pokerDesc")}
          art={<PokerArt />}
          accent="teal"
          leader={leaders["holdem"] ?? leaders["omaha"]}
          modes={[
            { label: t("games.holdem.name"), note: t("games.holdem.tag"), playTo: online ? "/games/holdem" : undefined, practiceTo: "/practice/holdem" },
            { label: t("games.omaha.name"), note: t("games.omaha.tag"), playTo: online ? "/games/omaha" : undefined, practiceTo: "/practice/omaha" },
          ]}
        />
        <GameLobbyCard
          title={t("games.dominoes.name")}
          tag={t("games.dominoes.tag")}
          description={t("games.dominoes.desc")}
          art={<GameArtwork game="dominoes" className="w-full h-full" />}
          accent="gold"
          leader={leaders["dominoes"]}
          modes={[{ label: t("games.dominoes.name"), playTo: online ? "/games/dominoes" : undefined, practiceTo: "/practice/dominoes" }]}
        />
        <GameLobbyCard
          title={t("games.backgammon.name")}
          tag={t("games.backgammon.tag")}
          description={t("games.backgammon.desc")}
          art={<GameArtwork game="backgammon" className="w-full h-full" />}
          accent="gold"
          leader={leaders["backgammon"]}
          modes={[{ label: t("lobby.nardiModes"), playTo: online ? "/games/backgammon" : undefined, practiceTo: "/practice/backgammon" }]}
        />
      </ul>
    </div>
  );
}

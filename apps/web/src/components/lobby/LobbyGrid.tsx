import { useState, type ReactNode } from "react";
import type { GameLeaderDto } from "@croco/shared/client";
import { useT } from "../../i18n";
import { GameLobbyCard, type LobbyMode } from "./GameLobbyCard";
import { BackgammonArt, BuraArt, DominoesArt, DurakArt, JapaneseJokerArt, JokerArt, PhurtiArt, PokerArt } from "./LobbyArt";

type Category = "all" | "cards" | "poker" | "board";

interface CatalogItem {
  id: string;
  category: Exclude<Category, "all">;
  featured?: boolean;
  title: string;
  tag: string;
  description: string;
  art: ReactNode;
  accent: "teal" | "gold" | "lime";
  leader?: GameLeaderDto;
  modes: LobbyMode[];
}

/**
 * Salon catalog: Joker as the featured horizontal centerpiece when showing all games,
 * paired with instant category filtering (All / Card games / Poker / Board games).
 */
export function LobbyGrid({ online, leaders = {}, header }: { online: boolean; leaders?: Record<string, GameLeaderDto>; header?: ReactNode }) {
  const t = useT();
  const [cat, setCat] = useState<Category>("all");

  const items: CatalogItem[] = [
    {
      id: "joker",
      category: "cards",
      featured: true,
      title: t("games.joker.name"),
      tag: t("games.joker.tag"),
      description: t("games.joker.desc"),
      art: <JokerArt />,
      accent: "gold",
      leader: leaders["joker"],
      modes: [
        { label: t("lobby.jokerStandard"), playTo: online ? "/games/joker" : undefined, practiceTo: "/practice/joker" },
        { label: t("lobby.jokerNines"), playTo: online ? "/games/joker" : undefined, practiceTo: "/practice/joker?ruleset=nines" },
      ],
    },
    {
      id: "japanese_joker",
      category: "cards",
      title: t("games.japanese_joker.name"),
      tag: t("games.japanese_joker.tag"),
      description: t("games.japanese_joker.desc"),
      art: <JapaneseJokerArt />,
      accent: "teal",
      leader: leaders["japanese_joker"],
      modes: [{ label: t("lobby.jjTarget"), note: t("lobby.jjTable"), playTo: online ? "/games/japanese_joker" : undefined, practiceTo: "/practice/japanese_joker" }],
    },
    {
      id: "bura",
      category: "cards",
      title: t("lobby.buraName"),
      tag: t("lobby.buraTag"),
      description: t("lobby.buraDesc"),
      art: <BuraArt />,
      accent: "gold",
      leader: leaders["bura3"] ?? leaders["bura5"],
      modes: [
        { label: t("lobby.bura3Mode"), note: t("games.bura3.tag"), playTo: online ? "/games/bura3" : undefined, practiceTo: "/practice/bura3" },
        { label: t("lobby.bura5Mode"), note: t("games.bura5.tag"), playTo: online ? "/games/bura5" : undefined, practiceTo: "/practice/bura5" },
      ],
    },
    {
      id: "phurti",
      category: "cards",
      title: t("games.phurti.name"),
      tag: t("games.phurti.tag"),
      description: t("games.phurti.desc"),
      art: <PhurtiArt />,
      accent: "lime",
      leader: leaders["phurti"],
      modes: [
        { label: t("lobby.phurtiDuel"), playTo: online ? "/games/phurti" : undefined, practiceTo: "/practice/phurti" },
        { label: t("lobby.phurtiTeams"), note: t("lobby.phurtiTeamsNote"), playTo: online ? "/games/phurti" : undefined, practiceTo: "/practice/phurti?players=4" },
      ],
    },
    {
      id: "durak",
      category: "cards",
      title: t("games.durak.name"),
      tag: t("games.durak.tag"),
      description: t("games.durak.desc"),
      art: <DurakArt />,
      accent: "gold",
      leader: leaders["durak"],
      modes: [
        { label: t("lobby.durakCombined"), playTo: online ? "/games/durak" : undefined, practiceTo: "/practice/durak" },
        { label: t("lobby.durakClassic"), playTo: online ? "/games/durak" : undefined, practiceTo: "/practice/durak?variant=classic" },
      ],
    },
    {
      id: "poker",
      category: "poker",
      title: t("lobby.pokerName"),
      tag: t("lobby.pokerTag"),
      description: t("lobby.pokerDesc"),
      art: <PokerArt />,
      accent: "teal",
      leader: leaders["holdem"] ?? leaders["omaha"],
      modes: [
        { label: t("games.holdem.name"), note: t("games.holdem.tag"), playTo: online ? "/games/holdem" : undefined, practiceTo: "/practice/holdem" },
        { label: t("games.omaha.name"), note: t("games.omaha.tag"), playTo: online ? "/games/omaha" : undefined, practiceTo: "/practice/omaha" },
      ],
    },
    {
      id: "dominoes",
      category: "board",
      title: t("games.dominoes.name"),
      tag: t("games.dominoes.tag"),
      description: t("games.dominoes.desc"),
      art: <DominoesArt />,
      accent: "gold",
      leader: leaders["dominoes"],
      modes: [{ label: t("games.dominoes.name"), playTo: online ? "/games/dominoes" : undefined, practiceTo: "/practice/dominoes" }],
    },
    {
      id: "backgammon",
      category: "board",
      title: t("games.backgammon.name"),
      tag: t("games.backgammon.tag"),
      description: t("games.backgammon.desc"),
      art: <BackgammonArt />,
      accent: "gold",
      leader: leaders["backgammon"],
      modes: [{ label: t("lobby.nardiModes"), playTo: online ? "/games/backgammon" : undefined, practiceTo: "/practice/backgammon" }],
    },
  ];

  const categories: Array<{ id: Category; label: string }> = [
    { id: "all", label: t("ui.catAll") },
    { id: "cards", label: t("ui.catCards") },
    { id: "poker", label: t("ui.catPoker") },
    { id: "board", label: t("ui.catBoard") },
  ];

  const visible = cat === "all" ? items : items.filter((i) => i.category === cat);
  const featured = cat === "all" ? visible.find((i) => i.featured) : undefined;
  const rest = featured ? visible.filter((i) => i.id !== featured.id) : visible;

  return (
    <div className="lobby-catalog">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {header ?? <div />}
        <div className="seg-bar max-w-full overflow-x-auto [scrollbar-width:none]" role="tablist" aria-label={t("lobby.choose")}>
          {categories.map((c) => (
            <button
              key={c.id}
              type="button"
              role="tab"
              aria-selected={cat === c.id}
              data-tone="gold"
              className="seg-pill shrink-0"
              onClick={() => setCat(c.id)}
            >
              {c.label}
            </button>
          ))}
        </div>
      </div>

      {featured && (
        <ul className="lobby-featured">
          <GameLobbyCard
            featured
            title={featured.title}
            tag={featured.tag}
            description={featured.description}
            art={featured.art}
            accent={featured.accent}
            leader={featured.leader}
            modes={featured.modes}
          />
        </ul>
      )}

      <ul className="lobby-strip">
        {rest.map((item) => (
          <GameLobbyCard
            key={item.id}
            title={item.title}
            tag={item.tag}
            description={item.description}
            art={item.art}
            accent={item.accent}
            leader={item.leader}
            modes={item.modes}
          />
        ))}
      </ul>
    </div>
  );
}

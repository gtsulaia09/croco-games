import { useState, type ReactNode } from "react";
import type { GameLeaderDto } from "@croco/shared/client";
import { useT } from "../../i18n";
import { GameLobbyCard, type LobbyMode } from "./GameLobbyCard";
import { BackgammonArt, BuraArt, DominoesArt, DurakArt, UnoArt, JapaneseJokerArt, JokerArt, PhurtiArt, PokerArt } from "./LobbyArt";

type Category = "all" | "cards" | "poker" | "board";

interface CatalogItem {
  id: string;
  index: string;
  category: Exclude<Category, "all">;
  featured?: boolean;
  title: string;
  tag: string;
  description: string;
  art: ReactNode;
  leader?: GameLeaderDto;
  modes: LobbyMode[];
}

/**
 * Architectural game directory: Joker as the horizontal split centerpiece when showing all games,
 * paired with editorial underline category tabs and a 1px hairline game matrix.
 */
export function LobbyGrid({ online, leaders = {}, header }: { online: boolean; leaders?: Record<string, GameLeaderDto>; header?: ReactNode }) {
  const t = useT();
  const [cat, setCat] = useState<Category>("all");

  const items: CatalogItem[] = [
    {
      id: "joker",
      index: "01",
      category: "cards",
      featured: true,
      title: t("games.joker.name"),
      tag: t("games.joker.tag"),
      description: t("games.joker.desc"),
      art: <JokerArt />,
      leader: leaders["joker"],
      modes: [
        { label: t("lobby.jokerStandard"), playTo: online ? "/games/joker" : undefined, practiceTo: "/practice/joker" },
        { label: t("lobby.jokerNines"), playTo: online ? "/games/joker" : undefined, practiceTo: "/practice/joker?ruleset=nines" },
      ],
    },
    {
      id: "japanese_joker",
      index: "02",
      category: "cards",
      title: t("games.japanese_joker.name"),
      tag: t("games.japanese_joker.tag"),
      description: t("games.japanese_joker.desc"),
      art: <JapaneseJokerArt />,
      leader: leaders["japanese_joker"],
      modes: [{ label: t("lobby.jjTarget"), playTo: online ? "/games/japanese_joker" : undefined, practiceTo: "/practice/japanese_joker" }],
    },
    {
      id: "bura",
      index: "03",
      category: "cards",
      title: t("lobby.buraName"),
      tag: t("lobby.buraTag"),
      description: t("lobby.buraDesc"),
      art: <BuraArt />,
      leader: leaders["bura3"] ?? leaders["bura5"],
      modes: [
        { label: t("lobby.bura3Mode"), note: t("games.bura3.tag"), playTo: online ? "/games/bura3" : undefined, practiceTo: "/practice/bura3" },
        { label: t("lobby.bura5Mode"), note: t("games.bura5.tag"), playTo: online ? "/games/bura5" : undefined, practiceTo: "/practice/bura5" },
      ],
    },
    {
      id: "phurti",
      index: "04",
      category: "cards",
      title: t("games.phurti.name"),
      tag: t("games.phurti.tag"),
      description: t("games.phurti.desc"),
      art: <PhurtiArt />,
      leader: leaders["phurti"],
      modes: [
        { label: t("lobby.phurtiDuel"), playTo: online ? "/games/phurti" : undefined, practiceTo: "/practice/phurti" },
        { label: t("lobby.phurtiTeams"), playTo: online ? "/games/phurti" : undefined, practiceTo: "/practice/phurti?players=4" },
      ],
    },
    {
      id: "durak",
      index: "05",
      category: "cards",
      title: t("games.durak.name"),
      tag: t("games.durak.tag"),
      description: t("games.durak.desc"),
      art: <DurakArt />,
      leader: leaders["durak"],
      modes: [
        { label: t("lobby.durakCombined"), playTo: online ? "/games/durak" : undefined, practiceTo: "/practice/durak" },
        { label: t("lobby.durakClassic"), playTo: online ? "/games/durak" : undefined, practiceTo: "/practice/durak?variant=classic" },
      ],
    },
    {
      id: "uno",
      index: "06",
      category: "cards",
      title: t("games.uno.name"),
      tag: t("games.uno.tag"),
      description: t("games.uno.desc"),
      art: <UnoArt />,
      leader: leaders["uno"],
      modes: [
        { label: t("lobby.unoClassic"), playTo: online ? "/games/uno" : undefined, practiceTo: "/practice/uno" },
        { label: t("lobby.unoTeams"), playTo: online ? "/games/uno" : undefined, practiceTo: "/practice/uno?mode=teams" },
        { label: t("lobby.unoElimination"), playTo: online ? "/games/uno" : undefined, practiceTo: "/practice/uno?mode=elimination" },
      ],
    },
    {
      id: "poker",
      index: "07",
      category: "poker",
      title: t("lobby.pokerName"),
      tag: t("lobby.pokerTag"),
      description: t("lobby.pokerDesc"),
      art: <PokerArt />,
      leader: leaders["holdem"] ?? leaders["omaha"],
      modes: [
        { label: t("games.holdem.name"), note: t("games.holdem.tag"), playTo: online ? "/games/holdem" : undefined, practiceTo: "/practice/holdem" },
        { label: t("games.omaha.name"), note: t("games.omaha.tag"), playTo: online ? "/games/omaha" : undefined, practiceTo: "/practice/omaha" },
      ],
    },
    {
      id: "dominoes",
      index: "08",
      category: "board",
      title: t("games.dominoes.name"),
      tag: t("games.dominoes.tag"),
      description: t("games.dominoes.desc"),
      art: <DominoesArt />,
      leader: leaders["dominoes"],
      modes: [{ label: t("games.dominoes.name"), playTo: online ? "/games/dominoes" : undefined, practiceTo: "/practice/dominoes" }],
    },
    {
      id: "backgammon",
      index: "09",
      category: "board",
      title: t("games.backgammon.name"),
      tag: t("games.backgammon.tag"),
      description: t("games.backgammon.desc"),
      art: <BackgammonArt />,
      leader: leaders["backgammon"],
      modes: (["georgian", "international", "long"] as const).map((v) => ({
        label: t(`gx.backgammon.values.${v}`),
        playTo: online ? "/games/backgammon" : undefined,
        practiceTo: v === "georgian" ? "/practice/backgammon" : `/practice/backgammon?variant=${v}`,
      })),
    },
  ];

  const countFor = (c: Category) => String(c === "all" ? items.length : items.filter((i) => i.category === c).length).padStart(2, "0");

  const categories: Array<{ id: Category; label: string; count: string }> = [
    { id: "all", label: t("ui.catAll"), count: countFor("all") },
    { id: "cards", label: t("ui.catCards"), count: countFor("cards") },
    { id: "poker", label: t("ui.catPoker"), count: countFor("poker") },
    { id: "board", label: t("ui.catBoard"), count: countFor("board") },
  ];

  const visible = cat === "all" ? items : items.filter((i) => i.category === cat);
  const featured = cat === "all" ? visible.find((i) => i.featured) : undefined;
  const rest = featured ? visible.filter((i) => i.id !== featured.id) : visible;

  return (
    <div className="lobby-catalog">
      <div className="catalog-toolbar">
        <div className="pb-2">{header}</div>
        <div className="rule-tabs max-w-full" role="tablist" aria-label={t("lobby.choose")}>
          {categories.map((c) => (
            <button
              key={c.id}
              type="button"
              role="tab"
              aria-selected={cat === c.id}
              className="rule-tab shrink-0"
              onClick={() => setCat(c.id)}
            >
              <span>{c.label}</span>
              <span className="rule-tab-count">{c.count}</span>
            </button>
          ))}
        </div>
      </div>

      {featured && (
        <ul className="lobby-featured">
          <GameLobbyCard
            featured
            index={featured.index}
            title={featured.title}
            tag={featured.tag}
            description={featured.description}
            art={featured.art}
            leader={featured.leader}
            modes={featured.modes}
          />
        </ul>
      )}

      <ul className="lobby-strip">
        {rest.map((item) => (
          <GameLobbyCard
            key={item.id}
            index={item.index}
            title={item.title}
            tag={item.tag}
            description={item.description}
            art={item.art}
            leader={item.leader}
            modes={item.modes}
          />
        ))}
      </ul>
    </div>
  );
}

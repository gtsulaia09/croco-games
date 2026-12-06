import { useState, type ReactNode } from "react";
import { GAME_CATALOG, type GameLeaderDto, type GameType } from "@croco/shared/client";
import { useT } from "../../i18n";
import { GameLobbyCard, type LobbyMode } from "./GameLobbyCard";
import { BackgammonArt, BuraArt, DominoesArt, DurakArt, UnoArt, JapaneseJokerArt, JokerArt, PhurtiArt, PokerArt } from "./LobbyArt";

type Category = "all" | "cards" | "poker" | "board";

interface CatalogItem {
  id: string;
  games: readonly GameType[];
  category: Exclude<Category, "all">;
  featured?: boolean;
  title: string;
  description: string;
  art: ReactNode;
  leader?: GameLeaderDto;
  modes: LobbyMode[];
}

/** Every table size the entry's games allow, e.g. Bura: 2 (three cards) and 2 or 4 (five cards). */
function seatCounts(games: readonly GameType[]): number[] {
  const all = new Set<number>();
  for (const g of games) {
    const info = GAME_CATALOG[g];
    const counts = info.seatCounts ?? Array.from({ length: info.maxPlayers - info.minPlayers + 1 }, (_, i) => info.minPlayers + i);
    for (const n of counts) all.add(n);
  }
  return [...all].sort((a, b) => a - b);
}

/**
 * The game directory: category tabs over a grid of game tables. Joker, the flagship, is the
 * large table when every game is shown.
 */
export function LobbyGrid({ online, leaders = {}, title }: { online: boolean; leaders?: Record<string, GameLeaderDto>; title: string }) {
  const t = useT();
  const [cat, setCat] = useState<Category>("all");

  const playersLabel = (games: readonly GameType[]) => {
    const counts = seatCounts(games);
    const min = counts[0]!;
    const max = counts[counts.length - 1]!;
    if (counts.length === 1) return t("ui.playersExact", { n: min });
    if (counts.length === 2 && max - min > 1) return t("ui.playersEither", { a: min, b: max });
    return t("ui.playersRange", { min, max });
  };

  const items: CatalogItem[] = [
    {
      id: "joker",
      games: ["joker"],
      category: "cards",
      featured: true,
      title: t("games.joker.name"),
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
      games: ["japanese_joker"],
      category: "cards",
      title: t("games.japanese_joker.name"),
      description: t("games.japanese_joker.desc"),
      art: <JapaneseJokerArt />,
      leader: leaders["japanese_joker"],
      modes: [{ label: t("lobby.jjTarget"), playTo: online ? "/games/japanese_joker" : undefined, practiceTo: "/practice/japanese_joker" }],
    },
    {
      id: "bura",
      games: ["bura3", "bura5"],
      category: "cards",
      title: t("lobby.buraName"),
      description: t("lobby.buraDesc"),
      art: <BuraArt />,
      leader: leaders["bura3"] ?? leaders["bura5"],
      modes: [
        { label: t("lobby.bura3Mode"), playTo: online ? "/games/bura3" : undefined, practiceTo: "/practice/bura3" },
        { label: t("lobby.bura5Mode"), playTo: online ? "/games/bura5" : undefined, practiceTo: "/practice/bura5" },
      ],
    },
    {
      id: "phurti",
      games: ["phurti"],
      category: "cards",
      title: t("games.phurti.name"),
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
      games: ["durak"],
      category: "cards",
      title: t("games.durak.name"),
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
      games: ["uno"],
      category: "cards",
      title: t("games.uno.name"),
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
      games: ["holdem", "omaha"],
      category: "poker",
      title: t("lobby.pokerName"),
      description: t("lobby.pokerDesc"),
      art: <PokerArt />,
      leader: leaders["holdem"] ?? leaders["omaha"],
      modes: [
        { label: t("games.holdem.name"), playTo: online ? "/games/holdem" : undefined, practiceTo: "/practice/holdem" },
        { label: t("games.omaha.name"), playTo: online ? "/games/omaha" : undefined, practiceTo: "/practice/omaha" },
      ],
    },
    {
      id: "dominoes",
      games: ["dominoes"],
      category: "board",
      title: t("games.dominoes.name"),
      description: t("games.dominoes.desc"),
      art: <DominoesArt />,
      leader: leaders["dominoes"],
      modes: [{ label: t("games.dominoes.name"), playTo: online ? "/games/dominoes" : undefined, practiceTo: "/practice/dominoes" }],
    },
    {
      id: "backgammon",
      games: ["backgammon"],
      category: "board",
      title: t("games.backgammon.name"),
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

  const countFor = (c: Category) => (c === "all" ? items.length : items.filter((i) => i.category === c).length);

  const categories: Array<{ id: Category; label: string }> = [
    { id: "all", label: t("ui.catAll") },
    { id: "cards", label: t("ui.catCards") },
    { id: "poker", label: t("ui.catPoker") },
    { id: "board", label: t("ui.catBoard") },
  ];

  const visible = cat === "all" ? items : items.filter((i) => i.category === cat);

  return (
    <section className="lobby-catalog" aria-labelledby="catalog-title">
      <div className="catalog-toolbar">
        <h2 id="catalog-title" className="catalog-title type-display">
          {title}
        </h2>
        <div className="rule-tabs max-w-full" role="group" aria-label={t("lobby.filterLabel")}>
          {categories.map((c) => (
            <button
              key={c.id}
              type="button"
              aria-pressed={cat === c.id}
              data-active={cat === c.id ? "true" : undefined}
              className="rule-tab shrink-0"
              onClick={() => setCat(c.id)}
            >
              <span>{c.label}</span>
              <span className="rule-tab-count">{countFor(c.id)}</span>
            </button>
          ))}
        </div>
      </div>

      <ul className="table-grid">
        {visible.map((item) => (
          <GameLobbyCard
            key={item.id}
            featured={cat === "all" && item.featured}
            title={item.title}
            players={playersLabel(item.games)}
            description={item.description}
            art={item.art}
            leader={item.leader}
            modes={item.modes}
          />
        ))}
      </ul>
    </section>
  );
}

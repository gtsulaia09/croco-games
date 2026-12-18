import { useState, type ReactNode } from "react";
import { useT } from "../../i18n";
import { GameLobbyCard, type LobbyMode } from "./GameLobbyCard";
import { BackgammonArt, BuraArt, DominoesArt, DurakArt, UnoArt, JapaneseJokerArt, JokerArt, PhurtiArt, PokerArt } from "./LobbyArt";

type Category = "all" | "cards" | "poker" | "board";

/** Lobby entries that group several games open the rules of their first game. */
const RULES_PAGE: Record<string, string> = { bura: "bura3", poker: "holdem" };

interface CatalogItem {
  id: string;
  category: Exclude<Category, "all">;
  title: string;
  tag: string;
  art: ReactNode;
  modes: LobbyMode[];
}

/** The game catalogue: an even grid of game tiles, filtered by the category tabs. */
export function LobbyGrid({ online, header }: { online: boolean; header?: ReactNode }) {
  const t = useT();
  const [cat, setCat] = useState<Category>("all");

  const items: CatalogItem[] = [
    {
      id: "joker",
      category: "cards",
      title: t("games.joker.name"),
      tag: t("games.joker.tag"),
      art: <JokerArt />,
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
      art: <JapaneseJokerArt />,
      modes: [{ label: t("lobby.jjTarget"), playTo: online ? "/games/japanese_joker" : undefined, practiceTo: "/practice/japanese_joker" }],
    },
    {
      id: "bura",
      category: "cards",
      title: t("lobby.buraName"),
      tag: t("lobby.buraTag"),
      art: <BuraArt />,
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
      art: <PhurtiArt />,
      modes: [
        { label: t("lobby.phurtiDuel"), playTo: online ? "/games/phurti" : undefined, practiceTo: "/practice/phurti" },
        { label: t("lobby.phurtiTeams"), playTo: online ? "/games/phurti" : undefined, practiceTo: "/practice/phurti?players=4" },
      ],
    },
    {
      id: "durak",
      category: "cards",
      title: t("games.durak.name"),
      tag: t("games.durak.tag"),
      art: <DurakArt />,
      modes: [
        { label: t("lobby.durakCombined"), playTo: online ? "/games/durak" : undefined, practiceTo: "/practice/durak" },
        { label: t("lobby.durakClassic"), playTo: online ? "/games/durak" : undefined, practiceTo: "/practice/durak?variant=classic" },
      ],
    },
    {
      id: "uno",
      category: "cards",
      title: t("games.uno.name"),
      tag: t("games.uno.tag"),
      art: <UnoArt />,
      modes: [
        { label: t("lobby.unoClassic"), playTo: online ? "/games/uno" : undefined, practiceTo: "/practice/uno" },
        { label: t("lobby.unoTeams"), playTo: online ? "/games/uno" : undefined, practiceTo: "/practice/uno?mode=teams" },
        { label: t("lobby.unoElimination"), playTo: online ? "/games/uno" : undefined, practiceTo: "/practice/uno?mode=elimination" },
      ],
    },
    {
      id: "poker",
      category: "poker",
      title: t("lobby.pokerName"),
      tag: t("lobby.pokerTag"),
      art: <PokerArt />,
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
      art: <DominoesArt />,
      modes: [{ label: t("games.dominoes.name"), playTo: online ? "/games/dominoes" : undefined, practiceTo: "/practice/dominoes" }],
    },
    {
      id: "backgammon",
      category: "board",
      title: t("games.backgammon.name"),
      tag: t("games.backgammon.tag"),
      art: <BackgammonArt />,
      modes: (["georgian", "international", "long"] as const).map((v) => ({
        label: t(`gx.backgammon.values.${v}`),
        playTo: online ? "/games/backgammon" : undefined,
        practiceTo: v === "georgian" ? "/practice/backgammon" : `/practice/backgammon?variant=${v}`,
      })),
    },
  ];

  const categories: Array<{ id: Category; label: string }> = [
    { id: "all", label: t("ui.catAll") },
    { id: "cards", label: t("ui.catCards") },
    { id: "poker", label: t("ui.catPoker") },
    { id: "board", label: t("ui.catBoard") },
  ];

  const visible = cat === "all" ? items : items.filter((i) => i.category === cat);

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
              {c.label}
            </button>
          ))}
        </div>
      </div>

      <ul className="game-grid">
        {visible.map((item) => (
          <GameLobbyCard
            key={item.id}
            title={item.title}
            tag={item.tag}
            art={item.art}
            modes={item.modes}
            rulesTo={`/rules/${RULES_PAGE[item.id] ?? item.id}`}
          />
        ))}
      </ul>
    </div>
  );
}

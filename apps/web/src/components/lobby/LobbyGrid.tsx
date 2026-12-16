import { useState, type ReactNode } from "react";
import type { GameLeaderDto } from "@corpo/shared/client";
import { useT } from "../../i18n";
import { GameLobbyCard, type LobbyMode } from "./GameLobbyCard";
import { BackgammonArt, BuraArt, DominoesArt, DurakArt, UnoArt, JapaneseJokerArt, JokerArt, MafiaArt, PhurtiArt, PokerArt } from "./LobbyArt";

type Category = "all" | "cards" | "poker" | "board" | "party";

/** The games are dealt in suit order (A, 2 … 10), so the index runs through all four inks. */
const DEAL = ["H", "D", "C", "S"] as const;
const suitOf = (index: string) => DEAL[(index === "A" ? 0 : Number(index) - 1) % DEAL.length] ?? "S";

/** Lobby entries that group several games open the rules of their first game. */
const RULES_PAGE: Record<string, string> = { bura: "bura3", poker: "holdem" };

interface CatalogItem {
  id: string;
  /** Rank in the suit: the games read A, 2 … 10. */
  index: string;
  category: Exclude<Category, "all">;
  title: string;
  tag: string;
  description: string;
  art: ReactNode;
  leader?: GameLeaderDto;
  modes: LobbyMode[];
}

/**
 * The game index: one ruled sheet in which the nine games read from ace to nine, dealt in turn
 * to hearts, diamonds, clubs and spades (each suit has its own ink), filtered by the category tabs.
 */
export function LobbyGrid({ online, leaders = {}, header }: { online: boolean; leaders?: Record<string, GameLeaderDto>; header?: ReactNode }) {
  const t = useT();
  const [cat, setCat] = useState<Category>("all");

  const items: CatalogItem[] = [
    {
      id: "joker",
      index: "A",
      category: "cards",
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
      index: "2",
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
      index: "3",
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
      index: "4",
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
      index: "5",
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
      index: "6",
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
      index: "7",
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
      index: "8",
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
      index: "9",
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
    {
      id: "mafia",
      index: "10",
      category: "party",
      title: t("games.mafia.name"),
      tag: t("games.mafia.tag"),
      description: t("games.mafia.desc"),
      art: <MafiaArt />,
      leader: leaders["mafia"],
      modes: [
        { label: t("lobby.mafiaClassic"), playTo: online ? "/games/mafia" : undefined, practiceTo: "/practice/mafia" },
        { label: t("lobby.mafiaExtended"), playTo: online ? "/games/mafia" : undefined, practiceTo: "/practice/mafia?preset=extended" },
      ],
    },
  ];

  const countFor = (c: Category) => String(c === "all" ? items.length : items.filter((i) => i.category === c).length);

  const categories: Array<{ id: Category; label: string; count: string }> = [
    { id: "all", label: t("ui.catAll"), count: countFor("all") },
    { id: "cards", label: t("ui.catCards"), count: countFor("cards") },
    { id: "poker", label: t("ui.catPoker"), count: countFor("poker") },
    { id: "board", label: t("ui.catBoard"), count: countFor("board") },
    { id: "party", label: t("ui.catParty"), count: countFor("party") },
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
              <span>{c.label}</span>
              <span className="rule-tab-count">{c.count}</span>
            </button>
          ))}
        </div>
      </div>

      <ol className="deck-list" data-cat={cat}>
        {visible.map((item) => (
          <GameLobbyCard
            key={item.id}
            index={item.index}
            suit={suitOf(item.index)}
            title={item.title}
            tag={item.tag}
            description={item.description}
            art={item.art}
            leader={item.leader}
            modes={item.modes}
            rulesTo={`/rules/${RULES_PAGE[item.id] ?? item.id}`}
          />
        ))}
      </ol>
    </div>
  );
}

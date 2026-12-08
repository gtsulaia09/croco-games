import type { FragmentPair } from "../merge";

/**
 * Text owned by: joker. Keys are merged over the base dictionaries (en.ts / ka.ts) — add new keys
 * here (any namespace, e.g. "opt.x", "errors.y", "gx.joker.z") or override base texts of this area.
 * Both languages must have exactly the same keys and {placeholders}.
 */
export const joker: FragmentPair = {
  en: {
    gx: {
      joker: {
        opt: { pairs: "Play in pairs (2 v 2)" },
        players: "Players",
        modes: { solo: "Every player alone", pairs: "Pairs (2 v 2)" },
        teams: { "0": "Team A", "1": "Team B" },
        teamScore: "Team score",
        partner: "Partner",
        pairsShort: "Pairs · 2×2",
        teamWins: "{team} wins the match",
        teamsDraw: "The teams finish level",
        setup: {
          text: "The usual house rules are set. Change any you like, then start.",
          more: "More rules",
          modes: { solo: "Solo", pairs: "Pairs (2\u00a0v\u00a02)" },
          trump: { choose: "Next player calls", lastCard: "Dealer's last card" },
          perCard: "Per card",
        },
      },
    },
  },
  ka: {
    gx: {
      joker: {
        opt: { pairs: "წყვილებში თამაში (ორი ორზე)" },
        players: "მოთამაშეები",
        modes: { solo: "ყველა თავისთვის", pairs: "წყვილებში (ორი ორზე)" },
        teams: { "0": "გუნდი ა", "1": "გუნდი ბ" },
        teamScore: "გუნდის ქულა",
        partner: "პარტნიორი",
        pairsShort: "წყვილები · 2×2",
        teamWins: "მატჩი მოიგო: {team}",
        teamsDraw: "გუნდებმა თანაბარი ქულით დაასრულეს",
        setup: {
          text: "ჩვეული წესები უკვე არჩეულია. შეცვალე რაც გინდა და დაიწყე.",
          more: "სხვა წესები",
          modes: { solo: "ყველა თავისთვის", pairs: "წყვილებში (2\u00a0×\u00a02)" },
          trump: { choose: "დილერის შემდეგი ამბობს", lastCard: "დილერის ბოლო კარტი" },
          perCard: "კარტზე",
        },
      },
    },
  },
};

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
        modeHints: {
          solo: "Four players, each for themselves.",
          pairs: "Partners sit opposite each other. Every rule applies to each player; the team score is the sum of both partners' scores.",
        },
        teams: { "0": "Team A", "1": "Team B" },
        teamScore: "Team score",
        partner: "Partner",
        pairsShort: "Pairs · 2×2",
        teamWins: "{team} wins the match",
        teamsDraw: "The teams finish level",
      },
    },
  },
  ka: {
    gx: {
      joker: {
        opt: { pairs: "წყვილებში თამაში (ორი ორზე)" },
        players: "მოთამაშეები",
        modes: { solo: "ყველა თავისთვის", pairs: "წყვილებში (ორი ორზე)" },
        modeHints: {
          solo: "ოთხი მოთამაშე, თითოეული თავისთვის.",
          pairs: "პარტნიორები ერთმანეთის პირისპირ სხედან. ყველა წესი თითოეულ მოთამაშეზე ვრცელდება; გუნდის ქულა ორივე პარტნიორის ქულების ჯამია.",
        },
        teams: { "0": "გუნდი ა", "1": "გუნდი ბ" },
        teamScore: "გუნდის ქულა",
        partner: "პარტნიორი",
        pairsShort: "წყვილები · 2×2",
        teamWins: "მატჩი მოიგო: {team}",
        teamsDraw: "გუნდებმა თანაბარი ქულით დაასრულეს",
      },
    },
  },
};

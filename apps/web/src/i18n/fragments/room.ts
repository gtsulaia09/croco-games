import type { FragmentPair } from "../merge";

/**
 * Text owned by the room / table infrastructure: the rule-defined chess clock (turn time + time
 * bank), team seats in the waiting room and room-level system messages.
 */
export const room: FragmentPair = {
  en: {
    lobby: {
      bura5Mode: "Five cards",
      phurtiDuel: "One against one",
      phurtiTeams: "Two against two",
      pokerName: "Poker",
      pokerTag: "2–10 players",
      pokerDesc: "Texas Hold'em and Omaha with virtual chips.",
    },
    clock: {
      title: "Game clock",
      turn: "Time for this move",
      bank: "Time bank (kept for the whole match)",
    },
    teams: {
      explain: "Team table: partners sit opposite each other. Pick a free seat to join a team.",
      team: "Team {team}",
      joinTeam: "Join team {team}",
      sitHere: "Sit here",
    },
    chat: {
      system: {
        clock_forfeit: "{name} used up the move time and the time bank and loses the match",
        clock_expired: "{name} used up the move time and the time bank",
        match_voided: "The match was cancelled because of a technical failure: no result is recorded. {reason}",
      },
    },
  },
  ka: {
    lobby: {
      bura5Mode: "ხუთკარტიანი",
      phurtiDuel: "ერთი ერთის წინააღმდეგ",
      phurtiTeams: "ორი ორის წინააღმდეგ",
      pokerName: "პოკერი",
      pokerTag: "2–10 მოთამაშე",
      pokerDesc: "ტეხასური ჰოლდემი და ომაჰა ვირტუალური ჩიპებით.",
    },
    clock: {
      title: "თამაშის საათი",
      turn: "სვლის დრო",
      bank: "დროის ბანკი (მთელი მატჩისთვის)",
    },
    teams: {
      explain: "გუნდური მაგიდა: პარტნიორები ერთმანეთის პირისპირ სხედან. გუნდში შესასვლელად აირჩიე თავისუფალი ადგილი.",
      team: "გუნდი {team}",
      joinTeam: "შესვლა გუნდში {team}",
      sitHere: "აქ დაჯდომა",
    },
    chat: {
      system: {
        clock_forfeit: "{name} — სვლის დრო და დროის ბანკი ამოიწურა, მატჩი წაგებულია",
        clock_expired: "{name} — სვლის დრო და დროის ბანკი ამოიწურა",
        match_voided: "მატჩი ტექნიკური ხარვეზის გამო გაუქმდა: შედეგი არ ჩაიწერება. {reason}",
      },
    },
  },
};

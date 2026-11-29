import type { FragmentPair } from "../merge";

/**
 * Text owned by: poker (Texas Hold'em and Omaha). Keys are merged over the base dictionaries
 * (en.ts / ka.ts). Both languages must have exactly the same keys and {placeholders}.
 */
export const poker: FragmentPair = {
  en: {
    poker: {
      hands: { royal_flush: "Royal Flush" },
    },
    gx: {
      poker: {
        holdemRule: "2 hole cards · Best five of your 2 hole + 5 community cards",
        omahaRule: "4 hole cards · Your hand must use exactly 2 hole + exactly 3 community cards",
        omahaHint: "Use exactly 2 of these 4 cards",
        ante: "Ante {n}",
        pots: "Pots",
        mainPot: "Main pot",
        sidePot: "Side pot {n}",
        uncontested: "Everyone else folded — no showdown",
        refunded: "Uncalled {amount} returned to {name}",
        noBetToCall: "No bet to call",
        betRange: "Min {min} · Max {max}",
        cannotRaise: "Raising is not allowed now",
        cannotAllIn: "All-in is not allowed now",
        optErrors: {
          smallAboveBig: "The small blind cannot be larger than the big blind.",
          buyInTooSmall: "The starting stack (buy-in) must be at least {bb} big blinds: {min}.",
          buyInTooLarge: "The starting stack (buy-in) can be at most {max}.",
        },
      },
    },
    errors: {
      cannot_check: "You cannot check — there is a bet to call.",
      nothing_to_call: "There is nothing to call.",
      raise_too_small: "That bet is below the minimum.",
      raise_too_large: "That bet is above the limit.",
      raise_not_allowed: "You cannot raise now.",
      allin_not_allowed: "You cannot go all-in now.",
      not_enough_chips: "You do not have that many chips.",
      match_over: "The match is over.",
    },
  },
  ka: {
    poker: {
      hands: { royal_flush: "როიალ-ფლეში" },
    },
    gx: {
      poker: {
        holdemRule: "2 ჯიბის კარტი · საუკეთესო ხუთი თქვენი 2 ჯიბის და 5 საერთო კარტიდან",
        omahaRule: "4 ჯიბის კარტი · კომბინაციაში ზუსტად 2 ჯიბის და ზუსტად 3 საერთო კარტი მონაწილეობს",
        omahaHint: "ამ 4 კარტიდან გამოიყენეთ ზუსტად 2",
        ante: "ანტე {n}",
        pots: "ბანკები",
        mainPot: "მთავარი ბანკი",
        sidePot: "გვერდითი ბანკი {n}",
        uncontested: "დანარჩენებმა ფოლდი გააკეთეს — შოუდაუნის გარეშე",
        refunded: "გაუთანაბრებელი {amount} დაუბრუნდა: {name}",
        noBetToCall: "გასათანაბრებელი ფსონი არ არის",
        betRange: "მინ. {min} · მაქს. {max}",
        cannotRaise: "ახლა რეიზი დაუშვებელია",
        cannotAllIn: "ახლა ოლ-ინი დაუშვებელია",
        optErrors: {
          smallAboveBig: "სმოლ ბლაინდი ბიგ ბლაინდზე დიდი ვერ იქნება.",
          buyInTooSmall: "საწყისი სტეკი (ბაი-ინი) მინიმუმ {bb} ბიგ ბლაინდი უნდა იყოს: {min}.",
          buyInTooLarge: "საწყისი სტეკი (ბაი-ინი) მაქსიმუმ {max} შეიძლება იყოს.",
        },
      },
    },
    errors: {
      cannot_check: "ჩეკი შეუძლებელია — ფსონი უნდა გაათანაბროთ.",
      nothing_to_call: "გასათანაბრებელი არაფერია.",
      raise_too_small: "ფსონი მინიმუმზე ნაკლებია.",
      raise_too_large: "ფსონი ლიმიტს აღემატება.",
      raise_not_allowed: "ახლა რეიზი შეუძლებელია.",
      allin_not_allowed: "ახლა ოლ-ინი შეუძლებელია.",
      not_enough_chips: "ამდენი ჩიპი არ გაქვთ.",
      match_over: "მატჩი დასრულებულია.",
    },
  },
};

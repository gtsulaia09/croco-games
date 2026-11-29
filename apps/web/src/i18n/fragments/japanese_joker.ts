import type { FragmentPair } from "../merge";

/**
 * Text owned by: japanese_joker. Keys are merged over the base dictionaries (en.ts / ka.ts) — add new keys
 * here (any namespace, e.g. "opt.x", "errors.y", "gx.japanese_joker.z") or override base texts of this area.
 * Both languages must have exactly the same keys and {placeholders}.
 */
export const japanese_joker: FragmentPair = {
  en: {
    jj: {
      firstFromHand: "The deal's first card comes from the hand",
      playHint: "Play a highlighted card from your hand or your open table cards — the card under a played table card goes to your hand",
    },
    errors: {
      first_card_from_hand: "The deal's first card must come from the hand.",
      offer_pending: "Wait for the answer to the doubling offer.",
      answer_offer_first: "Answer the doubling offer first.",
      double_not_allowed: "You cannot offer a higher stake now.",
      double_before_lead: "A higher stake can only be offered before you lead a trick.",
    },
    gx: {
      japanese_joker: {
        opt: {
          doubling: "Party Doubling",
          jokerLow: "House rule: a joker on the opponent's card may go low",
          lastPileToHand: "House rule: the last table stack goes to the hand",
        },
        values: { off: "Off", x2: "Up to ×2", x3: "Up to ×3", x4: "Up to ×4" },
        hints: {
          off: "No stake offers in this match.",
          x2: "Before leading a trick a player may offer to double the deal; the opponent accepts or declines.",
          x3: "Offers go up one step at a time: ×2, then ×3. A declined offer changes nothing.",
          x4: "Offers go up one step at a time: ×2, ×3, then ×4. A declined offer changes nothing.",
        },
        stake: "Stake",
        offer: "Offer ×{n}",
        offerHint: "Ask the opponent to play this deal for ×{n} points",
        offered: "{name} offers to play this deal for ×{n}",
        youOffered: "Waiting for the answer to your ×{n} offer…",
        accept: "Accept ×{n}",
        decline: "Decline",
        accepted: "Deal stake is now ×{n}",
        roundStake: "Stake ×{n}",
      },
    },
  },
  ka: {
    jj: {
      firstFromHand: "დარიგების პირველი კარტი ხელიდან ითამაშება",
      playHint: "ითამაშე განათებული კარტი ხელიდან ან მაგიდის ღია კარტებიდან — ნათამაშები მაგიდის კარტის ქვეშ მდებარე კარტი ხელში გადადის",
    },
    errors: {
      first_card_from_hand: "დარიგების პირველი კარტი ხელიდან უნდა ითამაშო.",
      offer_pending: "დაელოდე პასუხს გაორმაგების შეთავაზებაზე.",
      answer_offer_first: "ჯერ უპასუხე გაორმაგების შეთავაზებას.",
      double_not_allowed: "ახლა ფსონის გაზრდას ვერ შესთავაზებ.",
      double_before_lead: "ფსონის გაზრდა მხოლოდ სვლის დაწყებამდე შეიძლება.",
    },
    gx: {
      japanese_joker: {
        opt: {
          doubling: "პარტიის გაორმაგება",
          jokerLow: "საშინაო წესი: მეტოქის კარტზე ჯოკერი შეიძლება დაბლა ჩავიდეს",
          lastPileToHand: "საშინაო წესი: მაგიდის ბოლო წყება ხელში გადადის",
        },
        values: { off: "გამორთულია", x2: "×2-მდე", x3: "×3-მდე", x4: "×4-მდე" },
        hints: {
          off: "ამ მატჩში ფსონის გაზრდა არ შეიძლება.",
          x2: "სვლის დაწყებამდე მოთამაშეს შეუძლია დარიგების გაორმაგება შესთავაზოს; მეტოქე თანხმდება ან უარს ამბობს.",
          x3: "შეთავაზება თითო საფეხურით იზრდება: ჯერ ×2, შემდეგ ×3. უარი არაფერს ცვლის.",
          x4: "შეთავაზება თითო საფეხურით იზრდება: ×2, ×3, შემდეგ ×4. უარი არაფერს ცვლის.",
        },
        stake: "ფსონი",
        offer: "შესთავაზე ×{n}",
        offerHint: "სთხოვე მეტოქეს, ეს დარიგება ×{n} ქულაზე ითამაშოთ",
        offered: "{name} გთავაზობს ამ დარიგების თამაშს ×{n} ქულაზე",
        youOffered: "ელოდები პასუხს შენს შეთავაზებაზე: ×{n}",
        accept: "თანხმობა ×{n}",
        decline: "უარი",
        accepted: "დარიგების ფსონი ახლა არის ×{n}",
        roundStake: "ფსონი ×{n}",
      },
    },
  },
};

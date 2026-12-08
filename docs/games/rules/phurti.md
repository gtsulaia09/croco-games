# Phurti (ფურთი) — rules as implemented

Engine: `packages/game-engine/src/games/phurti/index.ts` · Board: `apps/web/src/games/PhurtiBoard.tsx`
Source: `game-rulesPrompt.md`, section "Phurti — Complete Game Rules".

## Players and deck
- 2 players (1 v 1) or 4 players in two teams of two; partners sit opposite (seats 0+2 v 1+3).
  Three players are rejected. In a team game everything (piles, points) is counted per team.
- Standard 52-card deck, no jokers.

## Dealing
- The first dealer is random; the dealer passes to the next seat every deal. The player after
  the dealer receives cards first and plays first; play goes round the table seat by seat.
- Every player gets 4 cards, then 4 cards are laid face up on the table.
- No jack may lie on the table at the start: a jack drawn for the table goes back into the deck,
  the deck is reshuffled and another card is drawn, until four non-jacks lie on the table.
- When every hand is empty and the deck still has cards, every player gets 4 more cards. No new
  cards are put on the table. (2 players: 6 rounds of dealing; 4 players: 3.)

## A turn
The player plays exactly one card from the hand. Capturing is optional — a card that captures
nothing (or whose player chooses not to capture) stays face up on the table.
- **Number cards 2–10 and aces (ace = 1)** take one or more *independent, disjoint* combinations
  of table number cards / aces; each combination plus the played card must total exactly 11.
  Example: a 3 takes an 8 and also 6+2 in the same turn. Kings, queens and jacks never count in
  a sum. Combinations made of the same ranks are *alternatives*, not extra captures: a 2 facing
  9♠ 9♥ 9♦ takes one 9 and the other two stay (a 3 facing 8, 8, 6, 2 takes one 8 plus 6+2).
- **Best (საუკეთესო)** sends exactly **one** combination, never several merged into one play:
  the combination with the most cards; between equally large ones, the one with more scoring
  cards (10♦ / 2♣ = 10, each club = 1), then card order. (Taking several different combinations
  by tapping them stays legal.)
- **Queen** takes exactly one queen; **king** takes exactly one king.
- **Jack (phurti)** always takes numbers, aces and other jacks. Queens and kings it takes in
  **pairs**: the largest even number of queens, and separately of kings — 2 queens → 2, 3 → 2
  (one stays), 4 → 4. The jack always takes what it can; with nothing it could take it stays on
  the table.
- The captured cards and the played card go to the player's (team's) pile.

Action: `{ type: "play", card, captures?: Card[][] }` — the groups are validated on the server
(cards on the table, disjoint, each group a valid capture for the played card). A jack sends no
groups. Error codes: `card_not_in_hand`, `not_your_turn`, `capture_wrong_sum`, `capture_overlap`,
`capture_not_on_table`, `capture_duplicate_combination`, `capture_face_card`, `capture_empty_group`, `face_takes_one`,
`face_takes_same_rank`, `jack_takes_all`, `match_over`.

## End of a deal
After the last card of the deck has been dealt and played, the side that made the **last
successful capture** takes every card still on the table, kings and queens included.

## Scoring (per deal, at most 5 points)
| Category | Points | Condition |
| --- | --- | --- |
| Most cards | 2 | strictly most cards **and** at least 27 (26–26: nobody) |
| Most clubs | 1 | strictly most clubs **and** at least 7 |
| 10♦ | 1 | the side holding it |
| 2♣ | 1 | the side holding it |

The board shows the breakdown after every deal. The match is played to 11 points (room option:
21). In four-player games points are per team.

## Hidden information
Other players' hands and the deck order never appear in any view, event or bot view — only hand
sizes and the number of cards in the deck. Captured piles are public summaries (cards, clubs,
whether 10♦ / 2♣ is in them), as every capture is made face up.

## Bots
- Easy: random legal move, preferring captures.
- Medium: most valuable capture (card count, 10♦, 2♣); otherwise places its least valuable card.
- Hard: also values clubs and jacks, likes clearing the table, keeps the phurti for a richer
  table while the deal goes on, prefers to dump kings/queens. The turn timeout plays the medium
  choice.

## Ambiguities and interpretations
- **Who starts / dealer rotation** (spec silent): random first dealer, dealer rotates each deal,
  the player after the dealer starts.
- **Jack is never optional**: playing a jack always takes everything it may. On a table with only
  a single queen and/or a single king (or an empty table) the jack stays.
  (`jack_takes_all` rejects a jack sent with chosen groups.)
- **Queens and kings in pairs** (owner's ruling, 2026-12; replaces the earlier even-table sweep):
  queens and kings are counted apart; with an odd count the one placed last on the table stays.
  A jack already on the table is always taken by another jack.
- **Nobody captured in a whole deal**: the cards left on the table stay unclaimed
  (`UNCLAIMED_WHEN_NO_CAPTURE`).
- **Tie at or over the target** after a deal: another deal is played until one side leads.
  Both sides over the target: the higher score wins.
- **Initial-table jack**: returned into the remaining deck, which is reshuffled before the
  replacement is drawn (so the jack can be dealt to a player later).
- **Identical combinations** (owner's ruling, 2026-12): one number card takes only one of several
  combinations with the same ranks (suits do not matter); the jack is exempt and still sweeps.
- **Best takes one combination** (owner's ruling, 2026-12): the Best button never merges
  alternatives; it picks the single best combination.
- **Legal-move list**: the engine lists "place" plus up to 24 maximal sets of disjoint
  combinations per card; `apply` accepts every valid choice, including non-maximal ones.

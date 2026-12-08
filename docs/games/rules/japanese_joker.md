# Japanese Joker (`japanese_joker`) — იაპონური ჯოკერი

Rules as implemented in `packages/game-engine/src/games/japanese_joker` (source: `game-rulesPrompt.md`,
the owner's rules handbook and mygame.ge). All rules are validated on the server.

## Players and cards
- Exactly 2 players.
- 36 cards: 6–A in four suits, with the black sixes (6♠, 6♣) replaced by two jokers (`X1`, `X2`).
- 18 "pairs": every trick takes one card from each player, so a deal has 18 tricks.
- Rank order of normal cards: A > K > Q > J > 10 > 9 > 8 > 7 > 6 (`rankValue` in `core/cards.ts`).

## Deal and trump
1. The pack is shuffled. The first trump declarer is chosen **at random**; after that the right to declare alternates every deal.
2. Each player gets 3 cards. The declarer, seeing only those 3, names a trump suit (♣ ♠ ♦ ♥) or **ბეზი** (no trump).
3. Then each player gets 15 more cards: 5 to the hand (8 in hand), 5 face down on the table, and 5 face up on top of them (five stacks). 3 + 5 + 10 = 18 per player, 36 in all. The other cards are not shown before trump is declared.
4. The declarer leads the first trick.

## Hand and table cards
- **Each player's first card of a deal comes from the hand**, so the whole first trick (lead and answer) is played from hands. After a player's own first card, that player may also play their face-up table cards. Enforced by the engine (`first_card_from_hand`), not only by the board (owner's rule, 2026-12-08).
- When a face-up table card is played, **the card under it goes into that player's hand**. The opponent sees only that the hand count went up, never which card it is. Face-down cards are never playable straight from the table.
- Each player plays only their own cards. Cards that have already been played, covered cards and the opponent's cards are rejected (`card_not_available`).
- **Last stack**: as soon as only one stack (an open card over a covered one) is left on a player's table, both cards go to that player's hand automatically. The opponent only sees the hand count grow (owner's rule, 2026-12-08; it was the house option `lastPileToHand`, which is still accepted and ignored).

## Following
- You must follow the led suit (from the hand or open table cards). If you can't, you must trump. If you can't do either, play any card. A joker may always be played.
- **Bez**: there is no trump. You still follow suit, but otherwise any card can be played.
- Trick winner (`japaneseTrickWinner`): a higher card of the led suit, otherwise a trump. In bez only a higher card of the led suit wins, or a joker.

## Jokers
- A joker beats every card, **including the other joker** (the second joker played wins).
- A **led joker** must name a suit and demands the highest card of it. The opponent must give their highest card of that suit (hand or open table) or a joker.
- If the opponent has no card of the named suit, the named suit is not trump and they have a trump, they must trump, and **the trump beats the joker**. With no such suit and no trump they may play any card, and the joker wins.
- House option **`jokerLow`** (off by default): a joker played on the opponent's card may be played "low" (გატანება) and gives the trick away.

## Scoring and match
- After 18 tricks the player with more tricks scores the difference (11:7 → 4, 9:9 → 0), multiplied by the deal's Party Doubling multiplier.
- Match target: 1, 3, 7, 11 or 21 (default 11). The match ends as soon as a player reaches or passes the target.

## Party Doubling (`doubling`: off / x2 / x3 / x4, default off)
- On your own turn, before leading a trick, you may offer the **next** multiplier of the current deal (×2, then ×3, then ×4). Steps can't be skipped, and offers stop at the table's limit.
- The opponent **accepts** (the deal is now worth the new multiplier) or **declines** (the offer is withdrawn and **nothing else happens**).
- The multiplier goes back to ×1 every deal.
- Logic: `doubling.ts`, kept separate from the trick engine.

## Timeouts and bots
- A timed-out turn plays a legal card and never offers.
- A timed-out answer to an offer declines it.
- Bots of every difficulty only play legal moves. Medium and hard bots offer when clearly ahead in tricks, and answer offers based on the trick lead and their trumps.

## Ambiguities and interpretations
- **Table distribution** (spec §3 asks for this to be confirmed): each player has their own 5 + 5 table cards and plays only from their own table. This accounts for all 36 cards.
- **"Table cards only after the first card"**: each player's own first card of each deal (owner's decision, 2026-12-08; before that the leader's first card opened both tables).
- **Covered card**: it always goes to the owner's hand (owner's decision, 2026-11-29). The old `revealMode` key is still accepted but ignored.
- **Who declares after the first deal**: the right alternates every deal.
- **Must trump when void**: from the handbook. The spec only states trump priority.
- **Tie at the target**: can't happen. Only one player scores per deal, so whoever reaches the target first is strictly ahead. A tie guard remains anyway.
- **Target 1**: 18 tricks always give an even difference, so the first decisive deal wins.
- **Doubling details the spec leaves open**: there are no penalties and no counter-offers. Either player may make the next offer on their own leading turn. Each player makes at most one offer per leading turn (anti-spam, `ONE_OFFER_PER_LEAD`).
- **`jokerLow`**: kept as a house rule but off by default, because the spec says a joker beats the other joker.

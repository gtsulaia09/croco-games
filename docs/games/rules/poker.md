# Poker — Texas Hold'em and Omaha (as implemented)

Both games run on one shared engine (`packages/game-engine/src/games/poker/`): betting, blinds,
pots and showdown are common; the deal size and the hand selection are game-specific. Short Deck
(6+) and Omaha Hi-Lo were removed (owner's decision). There is no real money: chips are virtual
match chips.

| | Texas Hold'em (`holdem`) | Omaha (`omaha`) |
|---|---|---|
| Players | 2–10 | 2–10 |
| Deck | 52 cards | 52 cards |
| Hole cards | 2 | 4 |
| Hand | best 5 of the 7 cards (any 0, 1 or 2 hole cards) | **exactly 2** hole cards + **exactly 3** community cards |
| Default limit | No-Limit | Pot-Limit |

## Table options

`startingChips` (the buy-in), `smallBlind`, `bigBlind`, `ante` (default 0), `bettingStructure`
(`no_limit` / `pot_limit` / `fixed_limit`), `maxHands` (the match ends after this many hands, or
when one player has all the chips), `blindLevelHands` (0 = off; otherwise blinds and ante double
every N hands).

## Buy-in and table stakes

- One central configuration: `POKER_TABLE_STAKES` in `table.ts`.
- **Minimum buy-in: 20 × the big blind** (the source says 20× but its example computes 10×; 20× was
  chosen). **Maximum buy-in:** configurable (`maxBuyInBigBlinds`), default none, as in the source;
  absolute engine limit 100,000.
- The config schema rejects `startingChips` below 20 × BB (or above the maximum) and a small blind
  larger than the big blind.
- Every player buys in for the same `startingChips` when the match starts. Chips never change during
  a hand except through betting and winning; nobody can add or remove chips at the table.

**Platform limitations (not implemented on purpose):** the room seats every player when the match
starts and no one can join a running match (late arrivals can only watch). Therefore there are no
mid-match joins, missed blinds, entry blinds, seat changes, rebuys, add-ons or cash-outs. A player
whose stack reaches 0 is out (busted) for the rest of the match. A disconnected player stays seated;
when his turn time runs out he checks if possible, otherwise folds.

## Button and blinds

- The first player seated (seat 0, the table creator) has the dealer button in hand 1; the player
  left of the button posts the small blind, the next one the big blind.
- **Dead button (TDA rule 32):** after that the big blind moves on to the next player in line every
  hand, so nobody ever skips the big blind; the small blind goes to last hand's big blind seat and
  the button to last hand's small blind seat. If that player has just busted, the small blind is
  dead (not posted) or the button lies on an empty seat.
- **Heads-up (standard rule):** the button posts the small blind and acts first before the flop;
  the other player posts the big blind and acts first on every later street. When the table goes
  heads-up, last hand's big blind takes the button, so nobody posts the big blind twice in a row
  (TDA rule 34, Robert's Rules 4.3).
- A player who cannot cover a blind or the ante posts what he has and is all-in. The amount to call
  is still the full big blind (except heads-up, where a big blind all-in for less than the small blind
  leaves the small blind nothing to call; the excess is returned).
- Antes (if set) are dead money collected before the blinds.

## Dealing and betting rounds

Hole cards are dealt one at a time clockwise, starting left of the button. One card is burned before the
flop (3 cards), the turn (1) and the river (1).

1. **Preflop:** the player left of the big blind acts first; the big blind acts last and, if nobody
   raised, has the option to check or raise.
2. **Flop, turn, river:** the first active player left of the button acts first.

A round ends when every player who can still act has acted and matched the highest bet. If at most
one player can still bet (the others are all-in), the remaining cards are dealt without betting.

## Actions

Fold, check (nothing to call), call, bet/raise (`raise` with the total street amount `to`), all-in.
Actions out of turn, duplicates, checking facing a bet, calling with nothing to call and betting
more than the stack are rejected by the server.

- **No-Limit:** minimum bet = big blind; minimum raise = the size of the last full bet/raise on the
  street (at least the big blind); maximum = the whole stack.
- **Pot-Limit:** same minimums; maximum raise to = current bet + (all chips in the middle including
  every bet on this street + the amount needed to call). Example: blinds 1/2, first to act may raise
  to 7. All-in is allowed when the stack is within that limit.
- **Fixed-Limit:** bets and raises are exactly the small bet (= big blind) preflop and on the flop,
  and the big bet (= 2 × big blind) on the turn and river; at most 4 bets per street (bet + 3 raises;
  the big blind counts as the first preflop bet). The cap stays on heads-up until the whole match is
  down to two players; from then on raising is unlimited (TDA rule 48). All-in is a call or a
  (possibly short) raise.
- **All-in for less / reopening:** an all-in that is less than a full raise does not change the
  minimum raise and does not reopen the betting for players who already acted (they may only call
  or fold) unless the raises since they acted add up to a full raise. Players who have not acted yet
  may raise. In Fixed-Limit an all-in of at least half a bet counts as a full raise; a smaller one
  lets the next players only call it or complete the bet.
- **Uncalled bets** are returned to the player who made them before the pots are awarded.

## Pots

Every distinct all-in level of a player still in the hand closes a pot: the main pot and as many side
pots as needed. A player can win only the pots he contributed to; folded players' chips stay in the
pots as dead money. Each pot is awarded on its own to the best hand among its eligible players; ties
split it equally. **Odd chips** go one at a time to the tied winners in clockwise order starting
from the first seat left of the button.

## Showdown

If everyone else folds, the last player wins without showing. Otherwise hands are shown in this
order: the last player who bet or raised on the final betting round first; if that round was checked
(or nobody could bet), the first active player left of the button; then clockwise.
- **All-in:** when a player still in the hand is all-in, every hand is tabled (TDA rule 16).
- **Otherwise (muck, owner's spec):** a hand that cannot beat or tie a hand already shown is mucked
  unseen (`mucked` in the hand summary); the winning hands are always shown. Pots are still decided
  by the server from every hand (cards speak).
Hole cards of players who folded are never shown to anyone.

## Hand rankings (both games, strongest first)

Royal Flush, Straight Flush, Four of a Kind, Full House, Flush, Straight, Three of a Kind, Two Pair,
One Pair, High Card. Ties are broken by the ranks that make the hand and then by kickers (all five
cards count). A-K-Q-J-T is the highest straight, A-2-3-4-5 the lowest (5-high); straights do not
wrap (Q-K-A-2-3 is not a straight). Suits never break ties.

## Match result

The match ends when one player holds all chips or after `maxHands`. Players still in are ranked by
chips; busted players by the hand in which they busted (later is better). Players busting in the
same hand: the one who started that hand with more chips finishes higher; equal stacks share the
place (Robert's Rules, tournaments 35).

## Ambiguities and interpretations

- Minimum buy-in 20× vs 10× BB → 20× (one constant). Maximum buy-in: none by default, configurable.
- Source heads-up text (dealer posts the big blind) is incorrect → standard heads-up rule used.
- "Pot Limit 85" → standard Pot-Limit; stakes are separate options.
- First button: the source says the first player to sit → seat 0 (table creator).
- Fixed-Limit cap of 4 bets applies heads-up too, until the match is down to two players (TDA 48);
  half-bet all-in rule as in Robert's Rules.
- Mucking is automatic (a hand that cannot win is not shown); with an all-in every hand is shown.
- Busts: dead button, and the heads-up switch never makes a player post the big blind twice in a
  row (changed 2026-12-01; before, the button simply moved to the next remaining player).
- Missed blinds, late joining, rebuys, add-ons: not possible on this platform (see above).

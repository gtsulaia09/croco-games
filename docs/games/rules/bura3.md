# 3-Card Bura (ბურა, 3 კარტი) — rules as implemented

Engine: `packages/game-engine/src/games/bura3/index.ts` · tests: `bura3/bura3.test.ts` ·
board: `apps/web/src/games/Bura3Board.tsx` · source: `game-rulesPrompt.md`, "3-Card Bura".

## Players and cards
- Two players, one against one.
- 20-card pack: T, J, Q, K, A in hearts, diamonds, spades and clubs. No jokers, no low cards.
- Card points: Ace 11, Ten 10, King 4, Queen 3, Jack 2 (120 in the pack).
- Card strength (separate from points): inside a suit A > T > K > Q > J. Any trump beats any
  non-trump. A card of another non-trump suit never beats.

## Who starts: one colour call per match
1. At the start of the match the server's secure RNG draws one player, who calls RED or BLACK
   (owner's spec, game-rulesPrompt.md "3-Card Bura" §1). Nothing is dealt before the call. With no
   call within the turn time (and time bank) the starter is drawn at random instead — not a loss.
   Nobody is asked again during the match.
2. Every hand: the pack is shuffled; three cards each are dealt one at a time, alternating (the
   opponent of the hand's starter first; in the first hand the caller's opponent first). The next
   card is turned face up: its suit is trump. It lies at the bottom of the stock and is the last
   card drawn.
3. First hand: the call is checked against the colour of that trump card (hearts/diamonds red,
   spades/clubs black). Correct → the caller makes the first move. Wrong → the opponent does.
4. Every later hand is started by the winner of the previous hand. After a drawn hand the same
   player starts again.
All of this is decided by the server from the room's configuration.

## Playing a trick
- The leader plays 1, 2 or 3 cards of one suit, in any order (never more cards than the
  opponent holds).
- The opponent answers with the same number of cards:
  - **Beat**: every led card is beaten one-for-one by a distinct card (higher card of its suit,
    or a trump). Then the answering player takes the trick.
  - **Surrender face down**: if they cannot (or do not want to) beat, they give the same number of
    cards face down; the leader takes the trick. If at least one led card stays unbeaten the
    leader takes the trick. Point totals are never compared.
- The trick winner takes all its cards (and their points). Both hands are refilled to three from
  the stock, trick winner first (a short stock is shared equally); the winner leads next.

## Face-down cards
- Surrendered cards are hidden from everyone — the receiver, the thrower, spectators and bots —
  in every view and event. Only their number is public (shown as a dashed "face down" counter).
- They still belong to the taker's pile and are counted by the server at a var, and when the hand
  ends. After the hand they are revealed in the hand result.

## Ending a hand
- **Var** (ვარ): only the player who has just taken the trick may call var, in the window right
  after that trick and before the stock is drawn (or pass, and play goes on). The other player
  cannot call it. The server counts the caller's whole
  pile, face-down cards included: 31 or more wins the hand, fewer loses it (the opponent scores).
  Nothing happens automatically at 31.
- **Bura** (ბურა, three trumps in hand): may be shown at any time — on your turn, out of turn,
  while answering, while a Party Davi offer is pending, in either malutka mode. It wins the hand
  regardless of points.
- **Royal bura** (სამეფო ბურა, table option, default off): three aces including the trump ace.
  Checked automatically whenever cards are dealt or drawn (the player on turn first); it wins the
  whole match at once. With the option off three aces mean nothing special.
- **Cards run out** without a var: more card points win the hand; 60 : 60 is a draw (nobody scores).

## Malutka (მალუტკა: three cards of one suit, not all trumps)
- **By turn**: a malutka is only used on your own turn, as an ordinary three-card lead (the
  opponent must beat all three).
- **Out of turn** (default): additionally, the answering player may lay all three cards over a
  one- or two-card lead. The leader then tops up to three cards (the led cards count) and takes the
  trick only by beating all three; otherwise the malutka takes it (unbeating top-up cards go face down).
- Three trumps are always a bura, never a malutka.
- Both players hold a malutka: the player on turn has priority — they may lead theirs first, and
  against a three-card lead there is no out-of-turn malutka.

## Calls and match
- Match target: 1, 3, 5, 7, 9 or 11 match points (31 is only the hand threshold).
- A won hand scores its current value: 1, or the called value.
- **Game type** (`gameType`): **Party Davi** (default) has calls; a **Normal** game has none — every
  hand is worth 1 (owner's spec).
- **Calls** (Party Davi only): on your
  own turn you may call the next level, strictly in sequence: davi 2 → se 3 → chari 4 → fanji 5 →
  shashi 6 (დავი, სე, ჩარი, ფანჯი, შაში). The opponent answers:
  - **accept**: the value rises, play resumes, and the accepting side gets the next call;
  - **counter-call**: the call stands and the next level is called back to the caller;
  - **surrender**: the hand ends and the caller wins the value from before the latest call
    (davi surrendered → 1). Only the hand is lost, not the match — the owner's decision of
    2026-12-01 (it matches the licensed Georgian operator rules, Betlive; the owner's spec had
    "loses the match").
  The value applies to the current hand; every new hand starts at 1.
- **Crawford rule** (Party Davi only; Betlive rules, BuraStars): when a player first comes one
  match point short of the target, the next hand is played without calls. Once per match; never
  in the first hand (so a 1-point match has none).
- The match ends when a player reaches the target, on royal bura, or on time.

## Clock
- 30 s per turn (15 s with "fast game") plus one 60 s time bank per player for the whole match;
  time beyond the turn allowance drains the bank, which is never reset.
- When turn time and bank are both used up the player loses the match (`forfeit`) — except during
  the colour call, where it only draws the starter at random.
- Without the rule clock (current room timer) a timeout plays a conservative move: random
  starter, accept an offer, show a bura, cheapest face-down answer, or the cheapest single lead.

## Table options
`targetPoints` (1/3/5/7/9/11), `gameType` (partyDavi / normal), `malutkaMode` (outOfTurn / byTurn),
`royalBura`, `fast`, `memoryAid` (shows the points of the face-up cards in your own pile; hidden
cards are never counted). Old configs are accepted: targets 6 → 5, 21 → 11; `raises: false` means a
Normal game; `firstColor` (the old creator's colour option), `deck` and `closedDiscards` are
ignored (live colour call, 20-card pack and face-down surrender are the rule).

## Ambiguities and interpretations
- **Colour call target**: the call is checked against the first hand's turned trump card.
- **Deal order**: the opponent of the hand's starter receives the first card (first hand: the caller's opponent).
- **Drawn hand**: the player who started it starts the next one.
- **Hidden cards and the thrower**: hidden from all views, the thrower's included (strictest reading).
- **Var timing**: only right after you take a trick, before the stock is drawn (the owner's rule,
  2026-12-18); never while answering, never by the player who lost the trick.
- **No var before the cards run out**: more points win, equal is a draw (previous behaviour kept).
- **Bura is a choice** (button, also out of turn) so a player may first raise the stakes; royal
  bura is automatic and resolved before an ordinary bura can be shown.
- **Malutka priority**: "the player on turn has priority" is implemented as: the leader may lead
  their malutka first and no out-of-turn malutka exists against a three-card lead. No extra
  clash rule was invented.
- **Call scope**: the value is per hand; calls only on your own turn; the accepting side calls
  next; the first call may come from either player. A counter-call takes the countered level.
- **Timeout result**: the match ends with the other player first; match scores stay as they were
  (no wallet; placements decide the result). A timed-out call answer accepts.
- **Out-of-turn bura in the room**: `actors()` lists the player on turn first and then a player
  holding a bura, so the room accepts the bura out of turn while timing only the player on turn.

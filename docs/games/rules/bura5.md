# 5-Card Bura — rules as implemented

Engine: `packages/game-engine/src/games/bura5/` (`index.ts`, `rules.ts`, tests in `bura5.test.ts`).
Board: `apps/web/src/games/Bura5Board.tsx`. Source: `game-rulesPrompt.md`, "5-Card Bura".

## Table
- 1 v 1 (2 players, default) or 2 v 2 (4 players; partners opposite, seats 0+2 against 1+3). 3 players are rejected.
  In 2 v 2 "player" in the rules means the team for points, var, davi and the match score. Play is clockwise.
- Seat 0 is the table creator; seat 1 is the creator's opponent.
- Options: match target 6 / 11 / 21 (default 11); malutka mode Out of turn / By turn (default Out of turn); host option "malutka against any lead" (default off).
  The Crawford rule is always on. Timers: the room's normal move timer (no per-game clock or time bank).

## Cards
- 36 cards: ♠ ♥ ♦ ♣ × A, 10, K, Q, J, 9, 8, 7, 6. No jokers.
- Strength A > 10 > K > Q > J > 9 > 8 > 7 > 6. Points A 11, 10 10, K 4, Q 3, J 2, 9–6 0 (120 in the pack).
  Strength and points are separate properties.
- A card beats another if it is a higher card of the same suit, or a trump against a non-trump.
  A trump is beaten only by a higher trump. A different non-trump suit never beats.

## Start of every hand: the colour call
1. Seat 1 calls RED or BLACK before any card is dealt.
2. The engine shuffles (server RNG), and the card that will be turned for trump is revealed.
3. If the call matches that card's colour, seat 1 leads the hand; otherwise seat 0 (the creator) leads.
   In 2 v 2 the same two seats are used (seat 1's team or seat 0's team starts).
4. The trump is the turned card's suit (one suit). The trump card lies face up at the bottom of the stock.
5. Five cards are dealt to each player one at a time, clockwise, starting with the player who leads.
6. If the call times out the engine guesses a colour at random (so the starter is random).

## Play
- The leader plays 1–5 cards of one suit (never more than every player holds).
- Every other player, in order, answers with the same number of cards:
  - **Beat and take** (`beat`): every led card is beaten one-for-one by a distinct card. In 1 v 1 this takes the trick
    immediately — this is the "Take" button. In 2 v 2 the cards become the set to beat for later players, and the
    last player to beat takes the trick.
  - **Give the cards** (`discard`): allowed whether or not the player could beat; the cards go to the player holding the trick.
- All cards of a trick are face up; the board shows the trick, then sweeps it to the winner. Every captured card is listed in
  the view ("Taken cards") so both sides see exactly what was taken.
- The trick winner leads next. After every trick the hands are refilled from the stock, one card at a time,
  **trick winner first**, then clockwise, until everyone has five or the stock is empty. The trump card is drawn last.
  After that there are no draws; play continues until all hands are empty. Hand sizes always stay equal.

## Malutka (five cards of one suit, not trumps)
- On your own lead it is simply led as a five-card move.
- Over a trick, before you have answered: it is laid as five cards and becomes the set to beat. Everyone else must
  then put five cards into this trick (players who already played top up to five) and takes it only by beating all five
  one-for-one. Without the host option it is allowed only against a single card led by an opponent which all five cards beat;
  with "malutka against any lead" it is allowed against any lead of 1–4 cards and need not beat it.
- **Out of turn** mode: you may lay it when it is not your turn — while another player is to lead (you then take the
  lead with it) or, in 2 v 2, while an earlier player still has to answer.
- **By turn** mode: only when your move is due (your lead or your answer).

## Bura (five trumps)
- May be shown at any moment of play — in or out of turn, in both malutka modes, also while a davi offer is pending.
- It wins the hand immediately, whatever the points, for the hand's current value.

## Winning a hand
- **Var**: on your own lead after your side has won a trick (the trick winner leads, so: right after winning a trick),
  you may declare var. With 61+ captured points (team total in 2 v 2) your side wins the hand; with fewer the opponents win it.
  Var is never automatic — reaching 61 does nothing by itself.
- **Bura**: see above.
- If the cards run out without a declaration, the side with 61+ wins the hand; 60 : 60 is a **draw**: no match points,
  recorded in the hand history as a draw, and the next hand starts normally.
- A won hand scores its current value in match points (1, or the accepted davi value).

## Calls: Davi, Se, Chari, Fanji, Shashi (parabura.ge rules)
- **Game type** (`gameType`): **Party Davi** (default) has calls; a **Normal** game has none (server-rejected:
  `normal_game`) — every hand is worth 1 and there is no Crawford hand (owner's spec).
- On your own turn (lead or answer) you may call the next value: Davi 2 → Se 3 → Chari 4 → Fanji 5 → Shashi 6, strictly in
  sequence. The next opponent clockwise answers:
  - **Accept**: the value rises and play resumes; the accepting side gets the next call (the same side never calls twice in a row).
  - **Counter-call**: the call stands and the next level is called back; the original caller answers it the same way.
  - **Surrender**: the hand ends at once and the calling side wins the value from before the latest call
    (Davi surrendered → 1; Davi, counter Se, surrendered → 2). Card points no longer matter. Only the hand is lost, not the match
    (the owner's decision of 2026-12-01; it matches the Betlive rules — the owner's spec had "loses the match").
- A timed-out answer accepts (a timeout never surrenders).

## Crawford rule (always on in a Party Davi game)
- When a side first comes exactly one match point from the target, the next hand is the Crawford hand: no davi offers
  (server-rejected: `crawford_hand`), shown as a "Crawford hand" badge. It happens once per match; davi resumes from the next hand.

## Match
- First side to reach the target wins the match (a surrender's points count towards it like any won hand).

## Ambiguities and interpretations
- Starting player: the specific table-creation rule is used — seat 1 calls, correct → seat 1 starts, wrong → creator starts — at
  the start of **every** hand. The call is checked against the colour of the card turned for trump; trump stays one suit.
- Cards are dealt after the call (so the caller's hand gives no hint) and from the starter.
- Draw order after a trick: winner first, then clockwise (kept from the previous engine).
- Moves must be of one suit (kept from the previous engine); answers may mix suits.
- "Take" button: there was no separate button in the engine. It is the answerer's "Beat and take" action (in 1 v 1 it collects
  the trick at once). Not beating is "Give the cards"; the cards then go to the trick holder, face up. Who receives cards follows the trick rule only.
- Malutka: a malutka trick is always five cards from everyone (the leader tops up too), so hands stay equal; the previous engine
  let the leader keep the rest of a single-card lead. Out-of-turn malutka = laid while another player is to lead, or before an
  earlier player has answered (2 v 2).
- Var eligibility: own lead after a won trick (from 3-Card Bura's "right after winning a trick").
- Crawford: once per match (standard Crawford rule), so "Davi resumes afterwards" holds.
- Closed (face-down) discards were dropped: the rules say taken cards are transferred face up.
- Technical-failure refunds are platform-level (an admin can void a match); there is no wallet.

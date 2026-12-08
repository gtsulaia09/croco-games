# Corpo Games — Game Rules

The rules of every game are kept in **one place each**: the per-game documents below describe the
rules exactly as the server engines in `packages/game-engine/src/games/` implement them, including
every house rule, room option and interpretation of an open point. The audit of those rules against
published sources, and its open questions, is in [`RULES_AUDIT.md`](RULES_AUDIT.md).

| # | Game | Game id | Players | Variants / room options | Rules |
|---|---|---|---|---|---|
| 1 | Joker — ჯოკერი | `joker` | 4 (alone or 2 v 2) | standard (24 deals) / nines (16 deals); nine-card trump: declared or dealer's last card; ხიშტი; პრემია; led-joker-trumped | [rules/joker.md](rules/joker.md) |
| 2 | Japanese Joker — იაპონური ჯოკერი | `japanese_joker` | 2 | target 1/3/7/11/21; Party Doubling off/×2/×3/×4; house rule `jokerLow`; the last table stack always goes to the hand | [rules/japanese_joker.md](rules/japanese_joker.md) |
| 3 | 3-Card Bura — ბურა 3 კარტით | `bura3` | 2 | target 1–11; Normal / Party Davi; live colour call; Crawford; malutka out of turn / by turn; royal bura; fast clock | [rules/bura3.md](rules/bura3.md) |
| 4 | 5-Card Bura — ბურა 5 კარტით | `bura5` | 2 or 4 (2 v 2) | target 6/11/21; Normal / Party Davi; malutka out of turn / by turn; malutka against any lead | [rules/bura5.md](rules/bura5.md) |
| 5 | Texas Hold'em — ტეხას ჰოლდემი | `holdem` | 2–10 | No-Limit (default) / Pot-Limit / Fixed-Limit; blinds, ante, blind levels | [rules/poker.md](rules/poker.md) |
| 6 | Omaha | `omaha` | 2–10 | Pot-Limit (default) / No-Limit / Fixed-Limit | [rules/poker.md](rules/poker.md) |
| 7 | Dominoes — დომინო | `dominoes` | 2 | target 75/175/255/355; 1–3 hands; normal / Party Davi | [rules/dominoes.md](rules/dominoes.md) |
| 8 | Nardi / Backgammon — ნარდი | `backgammon` | 2 | Georgian Nardi (default) / International Backgammon / Long Nardi; match 1–11 | [rules/backgammon.md](rules/backgammon.md) |
| 9 | Phurti — ფურთი | `phurti` | 2 or 4 (2 v 2) | target 11/21 | [rules/phurti.md](rules/phurti.md) |
| 10 | Durak — დურაკა | `durak` | 2–6 (classic 2–5) | classic / throw-in / transfer / combined (default) | [rules/durak.md](rules/durak.md) |
| 11 | Erti — ერთი | `uno` | 2–10 (teams: 4) | classic (default) / 2 v 2 teams / elimination; target 100–500; optional Swap / Shuffle Hands and Customizable wilds | [rules/uno.md](rules/uno.md) |
| 12 | Mafia — მაფია | `mafia` | 4–16 | Classic (default) / Extended / City / Full role selection / Custom; 40 roles (24 town, 8 Mafia / Triad, 8 neutral) chosen by the host; day / night rules and phase timers | [rules/mafia.md](rules/mafia.md) |

These are the twelve games of the lobby (`GameType` in `packages/shared`). Short Deck and Omaha Hi-Lo were
removed and are not played.

## Platform-wide rules

- **Server-authoritative.** Every action is validated by the engine on the server (turn, phase,
  ownership of the cards / tiles / checkers, game rules). The client only displays the seat's view.
- **Randomness.** Shuffles, deals and dice use the server's CSPRNG (`cryptoRng`, rejection sampling,
  Fisher–Yates). Seeded generators exist only in `packages/game-engine/src/testing`.
- **Hidden information.** Each seat receives only its own redacted view; spectators get the public
  view; bots get no more than their seat's view. Deck order is never sent.
- **Clock.** Games with a rule clock (3-Card Bura, Dominoes) get a per-player time bank enforced by
  the room; the others use the room's turn timer, whose timeout plays a conservative legal action.
- **Chips are virtual.** Poker uses virtual entertainment chips; there are no deposits, withdrawals
  or real-money balances. Staff can cancel a running match after a verified technical failure (no
  result, no rating change).

## History

The handbook of 2026-11-25 that this file used to contain is superseded and kept for older saved
games only: [`history/GAME_RULES_2026-11-25.md`](history/GAME_RULES_2026-11-25.md).

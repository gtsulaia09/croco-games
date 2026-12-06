# Design research — Croco Games (December 2026)

Research behind the "Card room after dark" redesign (`redesign/product-overhaul`). It covers
the product, the technical ground the design has to stand on, an audit of the interface as it was
on `main` (commit `c6f023a`), and the category the product competes in.

Sources: the repository itself (code, i18n strings, docs), screenshots of the previous interface
taken with Playwright + Microsoft Edge against the local dev server at 1440×900, 390×844 and
844×390, and the JokerStars study already recorded in [`DESIGN.md`](DESIGN.md) (2026-11-26).
No new competitor sites were browsed for this round; the category notes below are from that
study and general knowledge of the genre, and are marked as such.

## 1. The product

Croco Games is a web platform for the card and board games people play around a Georgian table:
**Joker** (the flagship, 4 players, bidding tricks), **Japanese Joker**, **Bura** (3- and 5-card),
**Phurti**, **Duraka**, **Uno**, **Poker** (Hold'em, Omaha), **Dominoes** and
**Nardi** (Georgian, international and long backgammon).

Two ways to play:

| Mode | Who | What it needs |
| --- | --- | --- |
| Live rooms | Signed-in players | Cloudflare Worker + Durable Objects backend, Firebase Auth; rooms, invites, chat, voice, ratings, leaderboards, friends |
| Practice | Anyone, no account | Runs entirely in the browser against bots (`@croco/game-engine`) |

The static GitHub Pages demo ships practice only (no backend configured → the app shows a notice
and routes everything to `/practice`).

**Audience.** Georgian-speaking players first (Georgian is the default locale, `ka`), English
second. The app is built to work on phones, including landscape at the table. The games are
social and long-running (a Joker game is 24 deals). Players know the rules; what they need
from the interface is to find a table quickly, see whose turn it is and read the score sheet.

**The interface's primary job.** Get a player to a table — a live room or a bot table — in as
few decisions as possible, then stay out of the way of the game.

## 2. Technical ground

- Monorepo (pnpm 10). `apps/web`: React 19, react-router 7 (hash router), zustand, Tailwind CSS
  v4 (`@theme` tokens become utilities), Vite 8, lucide-react icons, Vitest, Playwright.
- Game boards are mostly hand-written CSS (`games/premium.css`, `table.css`, `jokerSheet.css`, …)
  loaded with each lazy board chunk. They take colours from the platform tokens.
- Fonts are self-hosted (CSP `font-src 'self'`), so every typeface must be a free, redistributable
  file in `apps/web/src/fonts/`.
- i18n: `en.ts` / `ka.ts` plus fragments merged in order; a test enforces key parity, matching
  placeholders, Georgian script in `ka`, and that every literal `t("key")` exists.
- Performance budget (`scripts/bundle-budget.mjs`): initial JS ≤ 200 KB gz, lazy chunks ≤ 60 KB gz.

Constraint that shaped the typography: very few typefaces cover **Mkhedruli** (Georgian) well.
On Google Fonts the serious options are the Noto Georgian families (Sans, Serif), BPG-derived
families and a handful of display faces. Noto Sans Georgian is the only one with **both a
width axis (62.5–100) and a weight axis**, which allows one family to do condensed titles and
normal-width body text in both scripts.

## 3. Audit of the previous interface

Screenshots: `before/` set (see the visual QA report). The previous direction was described in
`DESIGN.md` as "Tbilisi Parlor & Architectural Ledger".

### What worked and was kept

- The **playing cards** (`games/cards.tsx`): real SVG faces with illustrated court cards and a
  jester joker. They are the best visual asset in the product and now carry the home page.
- The **tables**: container-query layouts, the Joker score sheet drawn as a paper *oqmi*, trick
  flights, compact phone HUD. Game logic and layouts were not touched.
- Self-hosted fonts, the CSP, the bundle budget, the i18n discipline.

### Problems

**Generic "generated" tells** (the look could have belonged to any product):

- Near-black mineral slate (`#0e100f`) with one emerald accent.
- Tracked-out monospace eyebrows above headings: "♠♥♦♣ · CROCO PARLOR", "—— ქართული
  კარტისა და სამაგიდო თამაშების კლასიკა", game names above the room seat list.
- Numbered markers on things that are not sequences: catalog tiles "№ 01 … 05", form sections
  "01 · Room basics … 04 · Game options", podium "I / II / III" plus "#1".
- Meta strings joined with middle dots ("4 მოთამაშე · 24 დარიგება"), monospace digits for every
  number (players, ratings, times), uppercase mono table headers.
- One 4 px radius on everything; hairline broadsheet layout.
- Two display families (Fraunces + Noto Serif Georgian) on platform pages, plus Plus Jakarta Sans
  and JetBrains Mono: four to five families, roughly 210 KB of fonts before any game loaded.

**Product and usability problems**

- **Each mode had its own Play button**, and every one led to the same rooms page ("Standard →
  Practice", "Nines → Practice"). Five tiles showed up to three identical-looking buttons.
- Counts disagreed: the hero badge said "08 თამაშები" while the filter said "ყველა 09".
- Untranslated text in the Georgian UI: "SEAT 01" in the waiting room, the modal close button
  announced as "close", avatars announced as "avatar".
- Dialogs had no focus trap; focus could leave an open modal behind the scrim.
- Filters and form-mode switches used `role="tab"` without tab panels.
- Small text: 10–11 px labels and timestamps in chat, tables and badges.
- Icon-only buttons in lists (remove, block, kick, mute) had the same accessible name on every
  row ("Remove"), so a screen reader could not tell which player they acted on.
- The settings page had no `<h1>`.

## 4. The category

*From the 2026-11-26 JokerStars study (recorded in `DESIGN.md`) and general knowledge of online
card rooms; not re-verified for this document.*

- **Georgian Joker sites** (JokerStars and similar) are functional and dense: lobby lists of
  tables, small cards, a busy chrome of tabs and counters. They win on familiarity and rules
  fidelity, not on clarity.
- **International card-game portals** (Spades, Hearts, Rummy sites and apps) lean on casino
  visual language: saturated gradients, glossy buttons, coins and bursts. It reads as gambling,
  which does not fit a platform for social games with friends.
- **Chess.com / Lichess** are the useful reference for a *games platform* rather than a casino:
  calm chrome, one obvious "Play" entry, the board as the only rich surface, ratings and
  leaderboards treated as plain data.

**Opportunity.** No one in the Georgian space presents these games as what they are — a
table you sit down at with people you know — in a way that is calm, legible in Georgian, and
fast on a phone. That is the position the redesign takes.

## 5. Design implications

1. The *table* is the product's object: the home page should open on a real table with real
   cards, and every game in the directory should look like a small table you can sit at.
2. Chrome around the tables must be quiet and warm, never casino-glossy.
3. One family for Georgian and Latin text, condensed for titles, so long Georgian words fit.
4. Every directory tile gets the same two actions in the same place; modes become a choice,
   not more buttons.
5. Accessibility fixes are part of the redesign: real labels, focus management, ≥ 12 px text,
   ≥ 3:1 component boundaries, ≥ 44 px touch targets on phones.

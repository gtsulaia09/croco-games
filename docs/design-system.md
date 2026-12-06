# Design system — Card room after dark

The implementation lives in [`apps/web/src/styles.css`](../apps/web/src/styles.css) (tokens in
`@theme`, components in `@layer components`, page compositions below it) and
[`apps/web/src/fonts/fonts.css`](../apps/web/src/fonts/fonts.css). Tailwind v4 turns every
`@theme` token into utilities (`bg-surface`, `text-text-2`, `rounded-control`, `border-line`).
Direction and rationale: [`design-direction.md`](design-direction.md).

## 1. Colour

Each material means one thing. Measured contrast ratios are WCAG 2.x relative-luminance
values (computed, not estimated).

### Room (walnut)

| Token | Hex | Use |
| --- | --- | --- |
| `bg` | `#1a1411` | Page |
| `bg-elevated` | `#211a15` | Dialog footers, a step above the page |
| `surface` | `#261e19` | Cards, panels, tiles |
| `surface-2` | `#30261f` | Secondary buttons, raised rows |
| `surface-3` | `#120d0b` | Inputs and inset wells (sunk below the surface) |
| `surface-hover` | `#3a2e26` | Hover on raised things |
| `line` / `line-strong` | `#382c23` / `#4d3e32` | Dividers / control borders |
| `line-input` | `#85705b` | Input borders: 3.48:1 on `surface`, 4.10:1 on `surface-3` (WCAG 1.4.11) |
| `brass-line` | `#6b5432` | Borders of brass-tinted notes |
| `rail` | `#3b2a1e` | Wooden rim of tables |

### Materials with a meaning

| Token | Hex | Meaning | Never use for |
| --- | --- | --- | --- |
| `paper` / `ivory` | `#f5eee2` | Card stock: the primary action, the cards | Backgrounds of sections |
| `paper-ink` | `#1a1411` | Ink on card stock (15.8:1) | — |
| `primary` = `gold` | `#d6ab5a` | Brass: ranks, leaders, focus ring, honour actions (`btn-gold`) | Ordinary buttons |
| `felt` / `felt-hi` / `felt-deep` | `#1e4836` / `#2a5d46` / `#12301f` | Only under games: tables, tile tops, the home table | Page or panel backgrounds |
| `lime` | `#4cc490` | Turn, presence, ready, rating gains | Decoration |
| `danger` | `#ec6d72` | Losses, destructive actions, errors | Emphasis |
| `warning` | `#e3a14a` | Reconnecting, rate limits, quota | — |
| `accent` | `#86b4dc` | Bots, moderators, invite-only rooms | — |
| `silver` / `bronze` | `#c9ccd0` / `#c98a5c` | 2nd and 3rd place | — |

### Text

| Token | Hex | On `bg` | On `surface` | On `surface-2` | On `felt` |
| --- | --- | --- | --- | --- | --- |
| `text` | `#f5ede1` | 15.70 | 14.10 | 12.71 | 8.88 |
| `text-2` | `#cdbfae` | 10.12 | 9.09 | 8.20 | 5.73 |
| `muted` | `#a19182` | 5.98 | 5.37 | 4.84 | 3.38 (large text only) |

Signals on `surface`: lime 7.49, warning 7.38, accent 7.47, danger 5.46, brass 7.67. Buttons:
ink on ivory 15.81, ink on brass 8.45, white on danger 5.72.

## 2. Typography

| Family | Files | Role |
| --- | --- | --- |
| **Croco Sans** — Noto Sans Georgian, variable `wdth` 62.5–100 and `wght` 100–900 | `noto-sans-georgian-{georgian,latin,latin-ext}-wdth-wght.woff2` (77 + 44 + 23 KB, split by `unicode-range`) | Everything on platform pages, both scripts |
| **Croco Paper** — Fraunces + Noto Serif Georgian | loaded with the game boards | Paper objects at the table only: score sheets, bid chips, declaration bubbles |
| **Croco Code** — JetBrains Mono | loads only where used | Invite codes, player IDs, audit hashes |
| Plus Jakarta Sans (Latin) | loads only with Uno | Uno card numerals |

All are SIL Open Font License 1.1, self-hosted.

**Two widths of one family.** Titles use the condensed width (`font-stretch: 76–80%`), body text
the normal width. Condensed Georgian keeps words like "ლიდერბორდი" or "მაგიდასთან" on one line at
display sizes, and the shared design keeps Georgian and Latin the same colour on the page.

| Role | Class / element | Size | Width | Weight | Line height |
| --- | --- | --- | --- | --- | --- |
| Home title | `.home-hero-title` | `clamp(2.6rem…4.75rem)`; `ka` `clamp(2.2rem…3.6rem)` | 76% | 780 | 1.02 / 1.1 `ka` |
| Page title | `h1` in `.doc-head` | `clamp(2rem…3rem)` | 78% | 760 | 1.06 / 1.14 `ka` |
| Game name in a tile | `.table-tile-name` | 30 px; featured `clamp(40px…60px)` | 76% | 780 | — |
| Dialog title | `.modal-title` | 22 px | 78% | 740 | 1.15 |
| Section title | `h2`, `.section-card-title` | 17 px | 100% | 680 | 1.25 |
| Form group title | `.form-section-title` | 15 px | 100% | 680 | 1.3 |
| Body | `body` | 15 px | 100% | 400 | 1.55; `ka` 1.62 |
| Secondary text | `text-[13px] text-text-2` | 13 px | 100% | 400–600 | — |
| Smallest text | `text-xs` | 12 px | 100% | — | Used for timestamps, chips; nothing smaller |

Rules: sentence case everywhere; no tracked capitals; numbers are tabular figures in the body
face (`font-variant-numeric: tabular-nums` is on `body`); mono only for codes.

## 3. Shape and space

| Token | Value | Object |
| --- | --- | --- |
| `--radius-tag` | 6 px | Chips, badges, form-letter squares |
| `--radius-control` | 8 px | Buttons, inputs, list containers, notices |
| `--radius-card` / `--radius-panel` | 12 px | Cards, panels, dialogs |
| `--radius-table` | 20 px | Game tiles, the home table rail |

Spacing follows Tailwind's 4 px scale. Page sections are 32–40 px apart on desktop, 20–32 px on
phones; panels pad 16–24 px.

**Navigation.** From 1024 px the four sections sit in the header (full labels; the staff "Admin"
link is icon-only until 1280 px). Below 1024 px — phones, tablets and landscape phones — they
live in the bottom tab bar (60 px, labels at 86% width so Georgian fits a 72 px tab). Signed in
on a phone, the header keeps notifications and the profile; the language switch moves to
Settings. Below 400 px the switch shows only the language it switches to. At a game table both
bars step aside.

**Layout.** Content column up to `max-w-7xl` with 16–24 px gutters. Home: hero (copy + table,
`1.12fr / 1fr` from 900 px), then the catalog with an optional 300–330 px side column (from
1280 px). The game grid is 1 column, 2 from 640 px, 3 from 1080 px; the flagship tile spans the
full row from 640 px and 2×2 from 1080 px.

## 4. Components

| Component | Class / file | Notes |
| --- | --- | --- |
| Primary button | `.btn-primary` | Ivory with a 2 px bottom edge, like a card's thickness. One per region |
| Honour button | `.btn-gold` | Brass; only "Return to your match" and "Ready" |
| Secondary / ghost / danger | `.btn-secondary`, `.btn-ghost`, `.btn-danger` | Sizes: 40 px; `.btn-sm` 34 px (40 px on touch); `.btn-lg` 48 px |
| Input | `.input` | 44 px below 768 px, 42 px from 768 px; `surface-3` fill, `line-input` border, brass focus ring |
| Check row | `.check-row` | Checkbox + label as one 44 px target |
| Segmented filter | `.seg-bar` + `.seg-pill` | 2–4 options that always fit on one line; `role="group"` + `aria-pressed`; active = ivory |
| Filter chips | `.chip-filters` + `.seg-pill` | Five or more filters (room list): chips wrap instead of scrolling off-screen; 36 px on touch |
| Underline tabs | `.rule-tabs` + `.rule-tab` | Filters (`aria-pressed`) or navigation (`aria-current="page"`), 44 px tall, count as a tag |
| Notice | `.notice-pill` | Page-level information line with a coloured left edge |
| Form outcome | `.form-alert`, `.form-note` | Error (`role="alert"`) / confirmation (`role="status"`) |
| Dialog | `Modal` in `components/ui.tsx`, `.modal-*` | Bottom sheet on phones, centred from 640 px; focus trap; Escape closes; focus returns; translated close label |
| Section card | `Section`, `.section-card*` | Titled panel for settings and lists |
| Empty state | `EmptyState`, `.empty-state*` | What is missing, in one sentence |
| Game tile | `GameLobbyCard`, `.table-tile*` | Felt top in a wooden rim; name, seats, description; modes as a radio group; two actions that follow the chosen mode |
| Data table | `<thead class="data-head">` | Sentence-case 12.5 px headings, no caps, no mono |
| Side ledger | `.ledger-sheet`, `.ledger-*` | Friends online, players online, recent matches |
| Podium | `.podium-ledger`, `.podium-cell` | Top three as an ordered list; first place brass-tinted |

## 5. Motion

- **One staged moment:** the deal on the home table (`deal-in`, 520 ms, 60 ms stagger,
  `--ease-out-quart`).
- Navigation: a 180 ms opacity fade on page change. Dialogs: 200 ms rise.
- Feedback: 140 ms colour transitions; buttons sink 1 px when pressed.
- `prefers-reduced-motion: reduce` collapses every animation and transition; animations pause in
  hidden tabs. Game card flights additionally check the preference in `games/ui/motion.ts`.

## 6. Accessibility rules built into the components

- Focus: 2 px brass outline, 2 px offset, on every focusable element (8.5:1 against the page).
- Text is never smaller than 12 px; body is 15 px.
- Icon-only buttons carry a label that names their target ("Remove: gio_t").
- Avatars are hidden from assistive tech unless they are the only content of a control.
- Filters use `aria-pressed`; navigation uses `aria-current`; dialogs use `aria-labelledby`;
  chat is a `role="log"`; unread notifications are announced as unread.
- Touch: inputs 44 px on phones; small buttons 40 px on coarse pointers; tab bar items 60 px.

## 7. Where to change what

- A colour or radius → the `@theme` block in `styles.css` (games pick it up through the tokens).
- A shared component → `@layer components` in `styles.css` and `components/ui.tsx`.
- Home and catalog → "Home" and "Game directory" sections in `styles.css`,
  `pages/Dashboard.tsx`, `components/lobby/`.
- Table chrome → `games/premium.css` (HUD, bars), board-specific CSS next to each board.

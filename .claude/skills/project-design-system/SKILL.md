---
name: project-design-system
description: Croco Games' "Card room after dark" design system — tokens, type, materials, components and the rules for using them. Use before writing or changing any UI in apps/web (pages, components, CSS, game chrome) so new work matches the system instead of inventing styles.
---

# Croco Games design system

Full reference: `docs/design-system.md`. Rationale: `docs/design-direction.md`. Implementation:
`apps/web/src/styles.css` (`@theme` tokens → Tailwind utilities; `@layer components`; page
sections below) and `apps/web/src/fonts/fonts.css`.

## The five materials (each means one thing)

| Material | Tokens / utilities | Means | Never |
| --- | --- | --- | --- |
| Walnut | `bg`, `bg-elevated`, `surface`, `surface-2`, `surface-3`, `line*` | The room around the games | — |
| Felt | `felt`, `felt-hi`, `felt-deep`, `rail` | A game table | Page or panel backgrounds |
| Ivory card stock | `paper`, `ivory`, `.btn-primary` | The main action; the cards | More than one primary per region |
| Brass | `primary` = `gold`, `.btn-gold` | Honour (ranks, leaders), focus, "return to match", "ready" | Ordinary buttons, decoration |
| Signals | `lime` turn/presence/gain, `danger` loss/destructive/error, `warning`, `accent` bots/moderators | State | Emphasis or decoration |

Text: `text` (primary), `text-2` (secondary, use for most supporting copy), `muted` (only on
walnut, never on felt for small text: 3.38:1).

## Type

- One family for both scripts: **Croco Sans** (`font-sans`, Noto Sans Georgian variable).
- Titles: condensed. Use `h1` (already condensed) or `.type-display` (76% width, 780 weight).
- Body 15 px; secondary 13 px (`text-[13px] text-text-2`); never below 12 px (`text-xs`).
- Numbers: tabular figures in the body face (already on `body`). **No `font-mono` for numbers.**
- `font-mono` / `.type-code` only for codes and IDs someone may read out (invite codes, player
  IDs, audit hashes). `--font-paper` only for paper objects at the table (score sheets, bids).
- Sentence case. No `uppercase`, no `tracking-wider`, no eyebrow labels above headings, no
  "01 ·" numbering unless the content is a real sequence, no "A · B · C" meta strings.

## Shape

`rounded-tag` 6 px (chips) · `rounded-control` 8 px (buttons, inputs, lists) ·
`rounded-panel`/`rounded-card` 12 px (panels, dialogs) · `--radius-table` 20 px (game tiles).
Never `rounded-[4px]`-style literals.

## Components to reuse (don't rebuild)

- Buttons: `.btn-primary`, `.btn-secondary`, `.btn-ghost`, `.btn-danger`, `.btn-gold`; sizes
  `.btn-sm` (34 px, 40 px on touch) and `.btn-lg` (48 px).
- Inputs `.input`, labels `.label`, hints `.field-hint`, checkbox rows `.check-row`,
  form groups `.form-section-title`, outcomes `.form-alert` / `.form-note`.
- Filters: `.seg-bar`/`.seg-pill` or `.rule-tabs`/`.rule-tab` with `role="group"`,
  `aria-pressed` and `data-active`; navigation tabs use `<nav>` + `aria-current="page"`.
- Page header: `.doc-head` > `.doc-head-main` (`h1` + optional `.doc-head-sub`) + `.doc-head-actions`.
- `Modal`, `ConfirmDialog`, `Section`, `EmptyState`, `ErrorText`, `Avatar`, `UserName` from
  `apps/web/src/components/ui.tsx`. `Modal` already traps focus and labels itself.
- Tables: `<thead className="data-head">`.

## Accessibility defaults

- lucide-react icons are already `aria-hidden`; icon-only buttons need `aria-label` naming the
  target: `` aria-label={`${t("friends.remove")}: ${user.username}`} ``.
- `Avatar` is decorative unless given `title`.
- Every user-visible string goes through `t()`; add keys to both `en` and `ka` (the i18n test
  checks parity and Georgian script). New platform keys go in `i18n/fragments/platform.ts`.
- Touch: inputs 44 px on phones; keep row actions ≥ 36 px (`size-9`), 40 px on touch.

## Motion

One staged moment only (the home deal). Everything else: ≤ 200 ms, answers the user, and is
collapsed by `prefers-reduced-motion` (global rule) and paused in hidden tabs.

## Before you finish

Run the `visual-qa` skill on the screens you touched, then `pnpm lint`, `pnpm typecheck`,
`pnpm test` and `pnpm build` (see `docs/TESTING.md`).

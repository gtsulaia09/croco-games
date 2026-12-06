---
name: design-refinement
description: The critique-and-fix loop for polishing a Croco Games screen — capture, critique against the direction, fix the weakest thing, re-capture — with the specific generic-design tells this product avoids. Use when a screen works but looks templated, unbalanced or unfinished, or after a large UI change.
---

# Design refinement (Croco Games)

Direction: "Card room after dark" (`docs/design-direction.md`). The table is the hero; walnut
room, felt only on tables, ivory for the main action, brass for honour. Spend boldness once.

## The loop

1. **Capture** the screen with the `visual-qa` skill at 1440×900 and 390×844 (add 1024×768 and
   844×390 for layouts that change at those widths). Use `--full` for long pages.
2. **Critique** one screenshot at a time. Write down the three weakest things, not a list of
   everything. Ask:
   - Where does the eye land first? Is that the one thing the player came for?
   - Does any material mean the wrong thing (felt behind a non-game panel, brass on a plain
     button, red used for emphasis)?
   - Is there empty space that reads as missing content (a big felt with small cards, an empty
     panel with no empty state)?
   - Do Georgian titles break into one word per line? Do buttons wrap or truncate?
   - Is anything there only to decorate?
3. **Fix the weakest one** with the smallest change that solves it, using existing tokens and
   components (`project-design-system` skill). Prefer removing over adding.
4. **Re-capture** and compare with the previous screenshot. Keep the change only if it is
   visibly better at every captured width. Repeat.
5. Before finishing, take one thing away (an icon, a border, a line of copy) and see if the
   screen is better without it.

## Tells to remove on sight

- Tracked-out uppercase labels and eyebrows above headings (`uppercase`, `tracking-wider`).
- Monospace for ordinary numbers or labels (`font-mono` outside codes and IDs).
- Numbered markers ("01 ·", "№", Roman numerals) on content that is not a sequence.
- Meta strings joined with middle dots ("4 players · 24 deals"); use separate spans with a gap.
- One radius on everything; identical cards with the same soft shadow for every block.
- Gradient washes, glows and decorative blobs; casino gloss (shine on buttons, gold glow).
- "→" appended to links and buttons; one word of a headline in a different colour.
- More than one `.btn-primary` in a region; several buttons that do the same thing.

## Examples from this codebase

- Flagship tile felt was mostly empty at desktop → bigger cards (`--cw`) and the hand
  centred in a 30 rem box so it stays a fan at every width (`styles.css`, "flagship table").
- Georgian hero title broke one word per line → wider copy column (`1.12fr / 1fr`) and a
  `ka`-specific size and measure (`html[lang="ka"] .home-hero-title`).
- Per-mode Play buttons that all opened the same page → a mode radio group and one pair of
  actions (`components/lobby/GameLobbyCard.tsx`).
- Duplicate brand under the header on Setup/Verify → removed.

## Done means

Captured, critiqued and fixed at all affected widths in `ka` and `en`; lint, typecheck, tests
and build pass; the change and any remaining weakness are written in
`docs/visual-qa-report.md`.

---
name: ux-audit
description: Audit a Croco Games screen or flow for usability problems (task flow, Georgian/English copy, states, consistency with the design system, accessibility basics) and produce a prioritised list of findings with file references. Use when asked to review, critique or audit a page, flow or component in apps/web.
---

# UX audit (Croco Games)

The product's job: get a player to a table — a live room or a bot table — in as few decisions as
possible, then stay out of the way of the game (`docs/design-research.md`).

## 1. Frame the audit

Write down, before looking at code:
- The screen or flow and its route (`apps/web/src/App.tsx` lists routes).
- Who reaches it (signed out / signed in / guest / admin; phone or desktop) and the one task
  they came to do.
- The states it can be in: loading, empty, error, success, offline/reconnecting, no backend
  configured (`backendConfigured` false → demo), and for rooms: waiting vs playing.

## 2. Look at it for real

Use the `visual-qa` skill to capture the screen at 1440×900, 390×844 and 844×390 in **ka** and
**en**. Read the screenshots. Do not audit from code alone; do not describe screens you did not
capture.

## 3. Walk the checklist

**Task flow**
- Is the primary action the only `.btn-primary` in its region, and is it where the eye lands?
- How many decisions before a player is seated? Can any be removed or defaulted?
- Do actions with the same effect look the same everywhere (e.g., every game tile: Play online
  + Practice, following the chosen mode)?
- Destructive actions (leave during a match, kick, delete account, block) confirm first and say
  what happens.

**Copy** (Georgian first)
- Every string comes from `t()`; no English left in the `ka` UI (look for literals in JSX).
- Buttons say exactly what happens ("Create room", not "Submit"); the same action keeps the
  same name through the flow.
- Errors say what went wrong and how to fix it; empty states invite the next action.
- Sentence case; no eyebrow labels, tracked capitals, "01 ·" numbering or "A · B" meta strings.
- Long Georgian words fit: check titles and buttons at 360 px wide.

**States**
- Loading has a `Spinner` or skeleton, not a blank area. Empty uses `EmptyState`. Errors use
  `ErrorText` (`role="alert"`). Confirmations use `role="status"`.

**Consistency** — against `docs/DESIGN.md` ("Four-Colour Deck, After Dark"): suit inks and section
colours, radii, type sizes, sentence-case labels (no tracked uppercase), components reused rather than rebuilt.

**Accessibility basics** — headings in order with one `h1`; icon-only buttons named with their
target; focus visible and trapped in dialogs; no text under 12 px; touch targets ≥ 36 px
(44 px for inputs on phones). Hand deeper checks to the `accessibility-reviewer` agent.

## 4. Report

For each finding:

```
[Severity] Title
Where: apps/web/src/pages/X.tsx:LINE (route, viewport, language)
What happens: concrete observation (screenshot path)
Why it matters: the player's task it blocks or slows
Fix: the specific change, using existing components/tokens
```

Severity: **Blocker** (task cannot be completed / content unreadable) · **Major** (slows the
main task, misleads, fails WCAG AA) · **Minor** (inconsistency, polish). Order by severity, then
by how often players hit it. Separate what you verified in the browser from what you inferred
from code.

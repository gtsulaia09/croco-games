---
name: visual-qa
description: Capture real browser screenshots of Croco Games routes at the eight QA viewports (desktop, tablet, phones, landscape), in Georgian and English, signed in or out, and report overflow, console/page errors and unmocked API calls. Use after any UI change in apps/web, before claiming a screen looks right.
---

# Visual QA (Croco Games)

The harness is `capture.mjs` next to this file. It drives the repository's own
`@playwright/test` with Microsoft Edge (Playwright's bundled Chromium is not required) in a fresh,
isolated browser context — no personal profile, cookies or saved logins are used.

## 1. Start the dev server

Start the `web` preview from `.claude/launch.json` (port 5173), or in a terminal:

```
pnpm --filter @croco/web dev
```

No backend is needed: signed-in screens get their `/api/*` responses from fixtures inside the
harness, and the session store is set through Vite's module graph. Nothing in `apps/web/src`
changes for QA.

## 2. Capture

```
node .claude/skills/visual-qa/capture.mjs <outDir> [routeFilter] [viewportFilter] [--lang=en|ka] [--full]
```

- `routeFilter` / `viewportFilter`: regular expressions, e.g. `"^(home|rooms)$"` and
  `"1440x900|390x844"`.
- Viewports: 1440×900, 1280×800, 1024×768, 768×1024, 390×844, 360×800, 844×390, 915×412
  (widths under 768 and heights under 500 run as touch devices).
- Routes: `home`, `practice`, `home-in` (signed in), `practice-out` (signed out with a backend
  configured, as in production), `rooms`, `leaderboards`,
  `leaderboards-joker`, `friends`, `notifications`, `settings`, `invite`, `login`, `setup`,
  `verify`, and every practice table `p-<game>`. Joker and Bura open on a rules screen; the
  harness also starts the table and saves `<route>-table.png`.
- `--lang` defaults to `ka` (the product default). Run `en` for at least the changed screens.
- `--full` captures the whole page instead of the viewport.
- Env: `PW_CHANNEL` (default `msedge`; `chromium` if installed), `QA_BASE` (default
  `http://localhost:5173/`).

Use a scratch folder outside the repository for `<outDir>`.

## 3. Read the output

The script prints `no problems` or one line per problem:

- `horizontal overflow Npx` — something is wider than the viewport. Always a bug.
- `pageerror` / `console` — runtime errors. Expected on auth screens only:
  `Firebase: Error (auth/invalid-api-key)` (no real Firebase key in QA).
- `unmocked: /api/...` — a call without a fixture. Expected: `/api/chat/<game>/ticket` (live chat
  needs the Worker). Anything else: add a fixture or investigate.

Then **open the screenshots and look at them**. Check, per screen: text clipped or overlapping,
Georgian titles breaking awkwardly, buttons wrapping, empty felt or empty panels, contrast of
small text, the mobile tab bar covering content, landscape tables fitting in 390 px of height.

## 4. Report honestly

List what was captured (routes × viewports × languages), the problems printed, and what you saw.
Name anything you could not exercise (live rooms over WebSocket, voice, real sign-in) instead
of implying it was checked. Record durable results in `docs/visual-qa-report.md`.

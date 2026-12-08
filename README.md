<div align="center">

<img src="apps/web/public/icon.svg" width="96" height="96" alt="Corpo Games logo" />

# Corpo Games

**Georgian card and board classics — live rooms with friends or practice against bots, on any screen.**

[![CI and Security Checks](https://github.com/gtsulaia09/croco-games/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/gtsulaia09/croco-games/actions/workflows/ci.yml)
[![Deploy Production](https://github.com/gtsulaia09/croco-games/actions/workflows/deploy-production.yml/badge.svg?branch=main)](https://github.com/gtsulaia09/croco-games/actions/workflows/deploy-production.yml)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-SPA-61dafb?logo=react&logoColor=black)
![Cloudflare](https://img.shields.io/badge/Cloudflare-Workers%20%C2%B7%20D1%20%C2%B7%20Durable%20Objects-f38020?logo=cloudflare&logoColor=white)
![OWASP ASVS](https://img.shields.io/badge/OWASP%20ASVS%205.0-Level%202-2ea44f)
![Languages](https://img.shields.io/badge/i18n-ქართული%20%C2%B7%20English-c8202c)

[Games](#-games) · [Features](#-features) · [Quick start](#-quick-start) · [Project layout](#-project-layout) · [Security](#-security) · [Docs](#-documentation)

</div>

---

## 🃏 Games

Twelve games, each a pure, server-authoritative engine in [`packages/game-engine`](packages/game-engine) with cryptographically secure shuffling, per-seat hidden cards, three bot levels, statistics, match history and leaderboards.

| | Game | Players | Highlights |
|:-:|---|:-:|---|
| 🃏 | **Joker** · ჯოკერი | 4 · 2 v 2 | Bid your tricks exactly and time the jokers; standard or nines, optional pairs |
| 🎴 | **Japanese Joker** · იაპონური ჯოკერი | 2 | Open and covered table cards; you score the trick difference |
| ♠️ | **Bura (3 cards)** · ბურა | 1 v 1 | Colour call, var at 31, bura and royal bura, malutka, Party Davi |
| ♣️ | **Bura (5 cards)** · ბურა | 1 v 1 · 2 v 2 | Var at 61, malutka modes, Party Davi with the Crawford rule |
| ♦️ | **Phurti** · ფურთი | 1 v 1 · 2 v 2 | Capture cards that add up to 11; the jack sweeps the table |
| ♥️ | **Duraka** · დურაკა | 2–6 | Russian Durak: classic, throw-in, transfer or combined |
| 🟥 | **Uno** · უნო | 2–10 | Full 108-card action deck; classic, 2 v 2 teams and elimination |
| 🎭 | **Mafia** · მაფია | 4–16 | Classic, Extended or a custom mix of 40 roles; secret night actions, votes, private Mafia chat |
| 💰 | **Texas Hold'em** · ტეხას ჰოლდემი | 2–10 | Side pots, No / Pot / Fixed Limit — virtual chips only |
| 💰 | **Omaha** · ომაჰა | 2–10 | Exactly 2 hole + 3 board cards |
| 🁫 | **Dominoes** · დომინო | 2 | Georgian rules: stavka, scoring in fives, pusta-pusta, riba |
| 🎲 | **Nardi** · ნარდი | 2 | Georgian Nardi, International Backgammon (cube, Crawford) and Long Nardi |

Full rules: [`docs/games/GAME_RULES.md`](docs/games/GAME_RULES.md) and one file per game in [`docs/games/rules/`](docs/games/rules/).

---

## ✨ Features

<table>
<tr>
<td width="50%" valign="top">

### 🎮 Play
- **Live rooms** — room browser with search and filters, passwords, invite codes and links
- **Practice mode** — every game against bots, right in the browser, even offline (PWA)
- **Fair tables** — the server deals and checks every move; you only ever see your own cards
- **Reconnect anywhere** — a bot keeps your seat warm and hands it back when you return

</td>
<td width="50%" valign="top">

### 👥 Social
- **Friends** — requests, blocking, live presence (online · away · in game)
- **Invitations** — direct invites, expiring links and real-time notifications
- **Table chat** — emojis, mute and report, plus a chat room for every game
- **Leaderboards** — ratings, statistics and match history per game

</td>
</tr>
<tr>
<td width="50%" valign="top">

### 🎨 Design
- Classic playing cards drawn as one small SVG each — no images, no WebGL
- Realistic tables from CSS materials, one felt per game
- Georgian (default) and English, with automated parity tests
- Responsive from 320 px phones to 1920 px screens

</td>
<td width="50%" valign="top">

### ⚡ Fast on any PC
- ~129 KB gzipped initial JavaScript, ~10 KB gzipped CSS
- Game engines and boards load only when a table opens
- Animations pause in hidden tabs; reduced motion is respected
- Bundle budgets enforced in CI

</td>
</tr>
</table>

---

## 🚀 Quick start

> **Requires** Node.js ≥ 22.13 and pnpm 10.28+.

```bash
# 1. Install exact lockfile versions
pnpm install --frozen-lockfile

# 2. Copy placeholders from .env.example (never commit .env or apps/worker/.dev.vars)

# 3. Create the local database
pnpm --filter @corpo/worker db:migrate:local

# 4. Start the API and the web app (two terminals)
pnpm --filter @corpo/worker dev     # API + Durable Objects → http://127.0.0.1:8787
pnpm --filter @corpo/web dev        # Web app             → http://127.0.0.1:5173
```

<details>
<summary><b>Full verification pipeline</b> (the same checks CI runs)</summary>

```bash
pnpm lint
pnpm typecheck
pnpm run check:security
pnpm test
pnpm build
node scripts/bundle-budget.mjs
pnpm --filter @corpo/web e2e        # Playwright, desktop + mobile
pnpm run sbom
```

</details>

---

## 🗂 Project layout

```text
croco-games/
├── apps/
│   ├── web/              React SPA: lobby, rooms, game boards, practice mode, PWA
│   └── worker/           Cloudflare Worker: REST API, WebSocket rooms (Durable Objects), D1
├── packages/
│   ├── game-engine/      Pure rules engines and bots for all eleven games
│   └── shared/           Types and schemas shared by the web app and the worker
├── database/migrations/  D1 schema migrations
├── docs/                 Architecture, rules, design, security and deployment guides
└── scripts/              Security checks, bundle budget, SBOM
```

**Runs on free tiers:** Cloudflare Workers, Durable Objects and D1, Firebase Authentication (Spark), and GitHub Pages for an isolated demo.

---

## 🔒 Security

Built against **OWASP ASVS 5.0.0 Level 2**, with Level 3 controls for authentication, authorization, admin MFA, cryptography and game integrity.

- Server-side Firebase token verification, session visibility and revocation
- Default-deny API, exact-origin CORS, strict CSP, strict input validation, prepared-only SQL
- One-time WebSocket tickets (CSWSH-protected) and per-seat view redaction
- Admins: TOTP MFA with recovery codes, step-up tokens, least-privilege roles, hash-chained audit log

> [!NOTE]
> Automated tests and internal threat modeling prepare the project for independent review; it is **not certified** until that review is done. Production stays gated on staging checks and security sign-off — see [`SECURITY.md`](SECURITY.md).
>
> The **GitHub Pages demo** is built from the same source but never touches production: without a separate demo backend, sign-in and multiplayer are switched off and only practice against bots is available.

---

## 📚 Documentation

| Area | Documents |
|---|---|
| **Architecture** | [Architecture](docs/architecture/ARCHITECTURE.md) · [Database](docs/architecture/DATABASE.md) · [API & WebSocket protocol](docs/architecture/API.md) |
| **Games & design** | [Game rules](docs/games/GAME_RULES.md) · [Design](docs/DESIGN.md) · [Localization glossary](docs/LOCALIZATION_GLOSSARY.md) |
| **Operations** | [Deployment](docs/deployment/DEPLOYMENT.md) · [Performance](docs/PERFORMANCE.md) · [Testing](docs/TESTING.md) · [Admin](docs/ADMIN.md) |
| **Security** | [Policy](SECURITY.md) · [Threat model](docs/security/THREAT_MODEL.md) · [Architecture](docs/security/SECURITY_ARCHITECTURE.md) · [Controls](docs/security/SECURITY_CONTROLS.md) · [ASVS checklist](docs/security/ASVS_CHECKLIST.md) |
| **Security details** | [Attack surface](docs/security/ATTACK_SURFACE.md) · [Authorization](docs/security/AUTHORIZATION_MATRIX.md) · [Authentication](docs/security/AUTHENTICATION_SECURITY.md) · [API](docs/security/API_SECURITY.md) · [WebSocket](docs/security/WEBSOCKET_SECURITY.md) · [Database](docs/security/DATABASE_SECURITY.md) |
| **Security operations** | [Secrets](docs/security/SECRETS_MANAGEMENT.md) · [Incident response](docs/security/INCIDENT_RESPONSE.md) · [Backup & recovery](docs/security/BACKUP_AND_RECOVERY.md) · [Test report](docs/security/SECURITY_TEST_REPORT.md) · [Dependency audit](docs/security/DEPENDENCY_AUDIT.md) · [SBOM](docs/security/sbom.cdx.json) |

---

<div align="center">

<sub>Georgian classics, played fair · virtual chips only — no real-money gambling.</sub>

</div>

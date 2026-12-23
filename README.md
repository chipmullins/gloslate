# Gloslate

A shared-expense tracker for roommates, friends and trips, with an iOS/Android/web client (Expo) and a Rails API. It keeps a running tab, does the split math and tells each person what to send. Payment happens in Venmo, Cash App or Zelle; Gloslate never holds or moves money.

Live at [gloslate.app](https://gloslate.app) (site) and [app.gloslate.app](https://app.gloslate.app) (web client). The iOS and Android apps are in testing.

Want to look around without signing up? [Try the demo](https://app.gloslate.app/demo): it makes a made-up home and a friend with a few months of history just for you, with a short "What to try" guide, and it resets after 24 hours. For the engineering behind it, read [Under the hood](https://gloslate.app/under-the-hood).

![Ruby on Rails 8](https://img.shields.io/badge/Ruby_on_Rails_8-CC0000?style=flat-square&logo=rubyonrails&logoColor=white) ![PostgreSQL](https://img.shields.io/badge/PostgreSQL_16-4169E1?style=flat-square&logo=postgresql&logoColor=white) ![React Native](https://img.shields.io/badge/React_Native-20232A?style=flat-square&logo=react&logoColor=61DAFB) ![Expo SDK 58](https://img.shields.io/badge/Expo_SDK_58-000020?style=flat-square&logo=expo&logoColor=white) ![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white) ![AWS](https://img.shields.io/badge/AWS-232F3E?style=flat-square&logo=amazonwebservices&logoColor=white) ![Docker](https://img.shields.io/badge/Docker-2496ED?style=flat-square&logo=docker&logoColor=white)

## Contents

- [Scope](#scope)
- [Architecture](#architecture)
- [Repository layout](#repository-layout)
- [The money model](#the-money-model)
- [Other design decisions](#other-design-decisions)
- [Testing](#testing)
- [CI/CD and releases](#cicd-and-releases)
- [Running locally](#running-locally)
- [Trade-offs and known limitations](#trade-offs-and-known-limitations)
- [How I built it](#how-i-built-it)

## Scope

- **Tabs:** homes (2–5 roommates, recurring bills, monthly statements), one-on-one tabs, and groups (trips, dinners) where more than one person can pay for an expense.
- **Splits:** equal, shares, percentages, exact amounts, or line by line from a receipt, where any item can be put on one person in full.
- **Settling:** "I paid" / confirm, partial payments and credits, a 30-day dispute window, and a "simplify debts" plan that settles a group in the fewest transfers.
- **Cross-tab netting:** one number per person across every tab you share with them, settleable in one step.
- **Requests and reminders:** public request pages behind unguessable tokens (first names and amounts only), and scheduled reminders with quiet hours.
- **Staff side:** a separate staff auth realm (password + TOTP), an audit log of every staff action, and a kill switch for the app API.

## Architecture

```mermaid
flowchart LR
  subgraph Clients
    iOS[iOS app]
    Android[Android app]
    Web[Web app<br/>React Native Web]
  end
  subgraph Server["AWS Lightsail (Docker Compose)"]
    Caddy[Caddy<br/>TLS + routing]
    Rails[Rails 8 API<br/>+ server-rendered pages]
    Jobs[Solid Queue workers]
    PG[(PostgreSQL 16)]
  end
  iOS & Android & Web -->|JSON over HTTPS| Caddy --> Rails
  Rails --> PG
  Jobs --> PG
  Rails -->|receipts, photos, backups| S3[(S3)]
  Jobs -->|email / SMS| SES_SNS[SES / SNS]
  Jobs -->|push| Expo[Expo Push<br/>APNs / FCM]
```

- **One client codebase:** the iOS, Android and web apps all come from `mobile/` (Expo, expo-router, TypeScript). The desktop web layout is a branch inside the same screens (`useLayout()`), not a separate app.
- **One Rails app:** it serves the JSON API for the clients, the staff API, the server-rendered marketing and request pages, and Gloslate Control (the staff console at `/control`).
- **Background work:** Solid Queue jobs post recurring bills, send reminders, auto-confirm payments and generate statements. Solid Cache backs rate limiting, so there's no Redis.
- **Deploys:** staging and production run side by side on one Lightsail server, set up by a script (`infra/lightsail/`). The server pulls images from GHCR, so GitHub never holds AWS credentials. DNS, email, storage and the site-down alert are defined in CloudFormation (`infra/aws/tabitat.yml`).

## Repository layout

```
api/
  app/services/        one service object per use case (expenses/, payments/, statements/, ...)
  lib/hometab/ledger/  the money engine: split, expense_debts, balances, simplify (plain Ruby)
  lib/hometab/money.rb integer-cent parsing and formatting
  app/controllers/v1/  app API · admin/ staff API · control/ Gloslate Control
mobile/
  src/app/             expo-router screens ((tabs)/, add, itemize, settle/, people/, ...)
  src/lib/             api client, session, offline outbox, live updates, receipt parsing
  src/components/      UI kit, pill tab bar, loaders, animations
  scripts/*.test.ts    unit tests for money and receipt logic
infra/lightsail/       server setup script and AWS helper
infra/aws/             CloudFormation (DNS, email, storage, alerts)
docs/                  decisions log, deploy, security, admin API
```

## The money model

This is the part I spent the most time on.

1. **Integer cents everywhere.** Amounts are integers in Postgres, Ruby and TypeScript, with no floats or decimals in app code. Parsing (`Hometab::Money.parse`, `mobile/src/lib/money.ts`) never goes through a float. When a split doesn't divide evenly, the leftover cents go to the payer's share, so totals always add back up exactly.

2. **Append-only ledger.** Expenses, edits, deletions and payments are recorded as `ledger_events`. An edit stores the old and new values, and nothing is updated in place. This is enforced twice:
   - in the model (`LedgerEvent` raises on update or destroy), and
   - in the database: a `BEFORE UPDATE OR DELETE` trigger raises `ledger_events is append-only` (`api/db/migrate/20261104170300_create_ledger_events.rb`), so a bug or a console session can't rewrite history either.

3. **Balances are derived, never stored.** `Hometab::Ledger` is plain Ruby with no Rails dependency:
   - `Split` turns an expense into per-person shares.
   - `ExpenseDebts` turns shares into who-owes-whom.
   - `Balances` nets those into positions.

   Because it's pure, it's tested without a database.

4. **Simplify debts.** `Ledger::Simplify` works from net positions and greedily matches the largest debtor with the largest creditor. That settles n people in at most n − 1 transfers. Ties are broken by id, so every member's phone shows the same plan.

5. **Frozen statements.** Monthly statements can't be updated once generated; a second trigger enforces it. Anything that changes afterwards shows up as an adjustment line on the next statement.

6. **Receipt items.** Receipt text is read on the phone; the photo isn't sent anywhere to be read. `mobile/src/lib/receipt.ts` parses the text into items, assigns each item to everyone or a subset, and spreads tax and tip in proportion. When only some items are picked, `pickedExtras` scales tax and tip to them (rounding half up, in whole cents). The saved itemization holds only the picked items.

## Other design decisions

- **Auth is provider-agnostic.** A `User` has many `Identity` rows (`provider`, `provider_uid`). Email codes, SMS codes, Apple, Google and Sign in with Glofly (my messaging app, OIDC with PKCE) all go through the same path. Adding a provider needs no schema change.
- **Live updates by polling a fingerprint.** Each focused screen calls `GET /v1/pulse` every 10 seconds, when the app comes back to the front, and when a push arrives. The response is a tiny version string, and screens reload only when it changes (`mobile/src/lib/live.ts`). I picked this over WebSockets to keep the single server simple; at 2–5 people per home it's cheap.
- **Offline writes.** Expenses added offline go into an outbox on the device (`mobile/src/lib/outbox.ts`) with a `client_id`. The server dedupes on it, so a retry after a dropped connection never creates the expense twice.
- **Kill switch.** Every app API route runs behind `Hometab::Pause` automatically. Only `/admin`, `/control`, `/up`, `/status` and static files are exempt, so a new endpoint can't accidentally skip it.
- **Staff realm.** Staff are separate from app users: their own table, sessions, password and TOTP. Every staff action writes an `AdminAuditEvent`. Control features get both a server-rendered page and a JSON endpoint, so a desktop console can be built on the API later.
- **Public request pages** are looked up by a random token and render only first names, amounts and the breakdown. They never show photos or other members.

## Testing

- **API:** 244 Rails tests across 36 files (models, services, controllers, integration), run against a real Postgres. The ledger engine has its own unit tests (`test/lib/ledger_test.rb`, `expense_debts_test.rb`) covering odd-cent rounding, multi-payer expenses, netting and simplify.
- **App:** TypeScript strict type checking, ESLint, and unit tests (`node --test`) for money parsing, receipt parsing and itemizing, and the Glofly sign-in handshake.
- **CI:** GitHub Actions runs both suites on every push and pull request (`.github/workflows/ci.yml`).

## CI/CD and releases

| Workflow | What it does |
| --- | --- |
| `ci.yml` | Rails tests on Postgres; app typecheck, lint and unit tests |
| push to `main` | Builds the API image to GHCR and deploys it to staging |
| `release.yml` | Promotes the exact staging image to production |
| `ota.yml` | Publishes a JS-only update to installed apps through EAS Update |
| `ios.yml`, `android.yml`, `play.yml` | Native builds through EAS (TestFlight, APK, Play `.aab`) |

Over-the-air updates only reach builds with the same native fingerprint. `ota.yml` compares the current fingerprint against `mobile/native-fingerprints.json` before publishing and fails if native code changed, so an update can't land on a build that can't run it.

## Running locally

```bash
# API (Ruby 3.3.6, PostgreSQL 16, libvips)
cd api && bundle install && bin/rails db:prepare
bin/rails s          # http://localhost:3000
bin/rails test

# App (Node 22)
cd mobile && npm install
EXPO_PUBLIC_API_URL=http://<your-ip>:3000 npx expo start
npm run typecheck && npm run lint && npm test
```

More in [`docs/running.md`](docs/running.md), [`docs/deploy.md`](docs/deploy.md) (AWS) and [`docs/ios.md`](docs/ios.md) (iOS builds).

## Trade-offs and known limitations

- **Single server.** Staging and production share one 2 GB Lightsail server. That's fine for the load and keeps costs low, but it's a single point of failure. Nightly Postgres backups go to S3; there's no hot standby.
- **Polling, not push.** Live updates can lag by up to 10 seconds, and polling costs a request per open screen. WebSockets (Action Cable) would be the next step if usage grew.
- **On-device OCR.** Receipt reading depends on the photo. Long or faded receipts can miss a line or misread a price, so every item stays editable.
- **Legacy internal names.** The app was renamed twice (HomeTab → Tabitat → Gloslate). I kept the internal names as they were: the `Hometab::` namespace, the bundle ID `app.tabitat` and the AWS `tabitat-*` resources. Renaming them would break installed apps and existing infrastructure for no user-facing gain.
- **No money movement, by design.** Gloslate links out to payment apps. A payment being "marked" or "confirmed" means a person said so, not that Gloslate verified a transfer.

## How I built it

I built Gloslate on my own, using Claude as an AI pair programmer. I wrote the spec and the rules for how money works first (integer cents, append-only ledger, frozen statements, no money movement), built and tested the ledger engine before any screen used it, and mocked up UI before building it. Every decision is dated in [`docs/decisions.md`](docs/decisions.md).

Other docs: [`docs/security.md`](docs/security.md) · [`docs/admin-api.md`](docs/admin-api.md) · [`docs/glofly-integration.md`](docs/glofly-integration.md) · [`docs/store-privacy.md`](docs/store-privacy.md)

---

© 2026 Chip Mullins. All rights reserved.

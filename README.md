<p align="center">
  <img src="docs/screenshots/logo.svg" width="96" alt="Gloslate logo: a bunny sitting on a slate with a check mark">
</p>

<h1 align="center">Gloslate</h1>

<p align="center">
  A shared-expense tracker for roommates, friends and trips, on iPhone, Android and the web.<br>
  Designed, built and run by Chip Mullins.
</p>

<p align="center">
  <a href="https://app.gloslate.app/demo"><b>Live demo, no sign-up</b></a> ·
  <a href="https://gloslate.app/under-the-hood"><b>How it's built</b></a> ·
  <a href="https://www.linkedin.com/in/chipmullins"><b>LinkedIn</b></a>
</p>

<p align="center">
  <img src="docs/screenshots/lake-weekend.png" alt="A five-person trip in Gloslate's demo: a map of who paid for what, with arrows showing the four payments that settle it">
</p>

My roommate and I split rent, utilities and a lot of food, and we kept track of it by texting each other and adding it up. I started Gloslate in November 2026 to do the math for us, and it grew to cover one-on-one tabs with friends and group trips.

The screens turned out to be the easy part. The hard part is that people have to believe the number. It has to be right to the cent, look the same on everyone's phone, and still make sense when someone asks "wait, why do I owe that?" three weeks later. Gloslate never touches the money itself: people pay each other in Venmo, Cash App or Zelle, and it keeps score.

**If you have three minutes,** open the [demo](https://app.gloslate.app/demo) and pick Lake weekend. It's the first problem below. Then pay Priya back and watch the slate clear.

## Problems worth reading about

### Ten debts, four payments

Five people go to a lake for a weekend. There are 12 expenses, everyone pays for something, and not everyone is in on everything. Add it up pair by pair and this is what's left:

<table>
  <tr>
    <th width="50%">Who owes whom, pair by pair</th>
    <th width="50%">What Gloslate asks for</th>
  </tr>
  <tr>
    <td valign="top">
      Ben → Sam $97.65<br>
      Ben → Nina $77.86<br>
      Maya → Sam $76.56<br>
      Nina → Sam $74.59<br>
      Theo → Maya $29.69<br>
      Theo → Ben $22.50<br>
      Theo → Nina $15.40<br>
      Theo → Sam $11.20<br>
      Maya → Ben $5.81<br>
      Maya → Nina $1.97
    </td>
    <td valign="top">
      Ben → Sam $147.20<br>
      Theo → Sam $78.79<br>
      Maya → Sam $34.01<br>
      Maya → Nina $20.64
    </td>
  </tr>
</table>

Everyone ends up in the same place either way. Gloslate drops the pairs, works out each person's total, and has whoever owes the most pay whoever is owed the most until it's done. A group of *n* people never needs more than *n* − 1 payments. Ties are broken by ID, so all five phones show the same plan.

The algorithm was the short part. The bug was everywhere else. The settle-up screen followed the plan, but leaving a group, forgiving a debt and sending reminders still used the pair-by-pair numbers, so you could pay exactly what Gloslate asked and still not be settled. A review of the group code caught it, and now they all follow the same plan.

Code: [`simplify.rb`](api/lib/hometab/ledger/simplify.rb), [`household.rb`](api/app/models/household.rb), [`review_fixes_test.rb`](api/test/integration/review_fixes_test.rb)

### Tapping "I paid" twice recorded two payments

This one showed up in the first week. A double tap sent two requests, the server believed both, and one person looked like they'd paid twice.

The app ignores a second tap now, but that isn't enough: a phone that loses its connection and tries again does the same thing. So the server handles it too:

- **One at a time.** Marking a payment locks the household row, so two requests can't both check first and then both write.
- **A repeat gets the first one back.** The same person marking the same amount to the same person within two minutes is treated as a retry, not a new payment.
- **You can't pay a debt twice while it's waiting.** An unconfirmed payment already counts against what you owe, so a second one can only cover what's left.

Expenses added offline have the same problem, and each one carries an ID made on the phone, so sending it again never adds it twice.

Code: [`mark.rb`](api/app/services/payments/mark.rb), [`double_mark_test.rb`](api/test/integration/double_mark_test.rb), [`outbox.ts`](mobile/src/lib/outbox.ts)

### A history nobody can edit, including me

If a balance is a number in a column, then any bug can change it and nothing says why. So Gloslate doesn't store balances. Every expense, edit, deletion and payment is written down as an event, and balances are worked out from what happened.

- **The database refuses changes.** A Postgres trigger rejects any update or delete on the ledger table. A bug can't rewrite history, and I can't do it from a console by accident.
- **Edits keep both versions.** The old and new values are saved side by side.
- **Statements stay closed.** Once a month is written it can't change. If someone fixes an old expense, it shows up as an adjustment on the next one.
- **There are no decimals.** Money is whole cents everywhere. If $84.37 is split two ways, each half rounds down to $42.18 and the person who paid takes the extra cent, so the total is always exactly $84.37.

The math itself is plain Ruby with no database or Rails in it. I wrote and tested it before I built any screens. [How the money math works](docs/money.md) goes through it step by step, with examples.

Code: [`split.rb`](api/lib/hometab/ledger/split.rb), [`balances.rb`](api/lib/hometab/ledger/balances.rb), [the trigger](api/db/migrate/20261104170300_create_ledger_events.rb), [`ledger_test.rb`](api/test/lib/ledger_test.rb)

### The homepage link that cut off every iPhone

Most app updates go out over the air. Expo only sends them to phones whose native code matches, and it checks that with a fingerprint of the native files.

When I moved Gloslate to its new domain, I changed a homepage URL in the receipt scanner's build file. It did nothing at runtime, but it changed the fingerprint. The next updates published without an error and reached no iPhones at all, because no phone had a build that matched.

I put the file back, and then made the mistake impossible to repeat quietly. The fingerprints of the builds people have installed are saved in the repo, and the release stops if the code no longer matches them.

Code: [`ota.yml`](.github/workflows/ota.yml), [`native-fingerprints.json`](mobile/native-fingerprints.json)

### Signing in with my other app, safely

Gloslate has a "Sign in with [Glofly](https://github.com/chipmullins/glofly)" button, so one of my apps vouches for who you are in another. A security review before I switched it on turned up a way to misuse it.

Say someone makes a Glofly account using your email and signs in to Gloslate with it. If Gloslate copied that email onto the new account, then the day you signed in with a code sent to your real inbox, you'd land in *their* account.

So an email from Glofly is kept as a note and never becomes the account's email. If it matches someone who already exists, Gloslate asks them to sign in and link the two. It never merges them silently.

Code: [`glofly_flow.rb`](api/app/services/auth/glofly_flow.rb), [`provider_sign_in.rb`](api/app/services/auth/provider_sign_in.rb), [`glofly_sign_in_test.rb`](api/test/integration/glofly_sign_in_test.rb)

## How it fits together

```mermaid
flowchart LR
  A["iPhone, Android and web (one Expo codebase)"] -->|JSON over HTTPS| C["Caddy"]
  C --> R["Rails 8 (API, public pages, staff console)"]
  R --> P[("PostgreSQL 16: ledger, accounts, job queue")]
  J["Solid Queue (bills, reminders, statements)"] --> P
  R --> F[("S3: receipts, photos, backups")]
  J --> N["Push, email and texts"]
```

| Part | What I used | Why |
|---|---|---|
| Server | Ruby on Rails 8 | I like Ruby, and Rails covers the API, the public pages, the staff console and the scheduled work in one app. |
| Data | PostgreSQL | Money needs transactions, row locks and triggers. It also runs the job queue and rate limits, so there's no Redis to look after. |
| Apps | React Native (Expo), TypeScript | One codebase for iPhone, Android and the web. The desktop layout is a branch inside the same screens, not a second app. |
| Receipts | Apple Vision, ML Kit | Receipts are read on the phone, so nobody's photo is sent off to be scanned. |
| Live updates | Polling a tiny fingerprint every 10 seconds | Screens reload only when it changes. For a few people per household, it's much simpler than running WebSockets. |
| Hosting | AWS Lightsail, Docker, Caddy | About $12 a month. The server pulls its own updates, so GitHub never holds AWS keys. |

## Testing and releases

The API has 266 tests, run against a real Postgres on every push. The money engine has its own, with no database, and the fixes from my security reviews have regression tests.

Each release boots the exact image it's about to ship against an empty database. It has to migrate, serve real pages and keep its background jobs running before staging gets it. Production then gets that same image, not a new build.

More in [tests and releases](docs/releases.md).

## Staff access

Running an app with other people's balances in it means being careful with my own access too. Staff accounts are separate from app users, with their own table, sessions and routes, and signing in takes a password and an authenticator code every time. Staff actions go into an audit log that the app won't edit or delete, with passwords and codes left out.

More in [security notes](docs/security.md) and the [staff API](docs/admin-api.md).

## Where to look in the code

| If you're interested in | Start with |
|---|---|
| Splitting a receipt line by line, with tax and tip | [`receipt.ts`](mobile/src/lib/receipt.ts), [`receipt.test.ts`](mobile/scripts/receipt.test.ts) |
| One balance per person across every tab you share | [`people/net.rb`](api/app/services/people/net.rb) |
| Sessions (only a hash of each token is stored) | [`session.rb`](api/app/models/session.rb) |
| The kill switch that every app route sits behind | [`pause.rb`](api/lib/hometab/pause.rb) |
| The demo, which builds a private world for each visitor through the same code real accounts use | [`demo/create.rb`](api/app/services/demo/create.rb), [`demo/reply.rb`](api/app/services/demo/reply.rb) |
| Staff sign-in and the audit log | [`staff/sign_in.rb`](api/app/services/staff/sign_in.rb), [`admin_audit_event.rb`](api/app/models/admin_audit_event.rb) |

## How I worked

I built Gloslate on my own, using Claude as an AI pair programmer. I decide what gets built, set the rules for how money works, pick the designs from mockups, and test and run it in production. The rules came first: whole cents, a ledger that can't be edited, and no moving money. The [decisions log](docs/decisions.md) has the reasons, by date.

## What I'd do differently

- **Settle on a name first.** It was HomeTab, then Tabitat, then Gloslate, all in the first week. The old names are still in the code and the AWS resources, because changing them would break apps people have installed.
- **Guard over-the-air updates from the first one,** instead of after one went nowhere.
- **Give every feature one place to ask "who owes whom?"** from the start. Group plans came later, and every screen that kept the old answer was a bug.

## Known limitations

- **The settle-up plan is short, not always the shortest.** Finding the true minimum gets slow quickly as groups grow, so I chose a simple rule. [Here's an example where it takes one extra.](docs/money.md#5-simplify-settling-a-group)
- **One server.** Staging and production share it, with nightly backups to S3. If it goes down, so does Gloslate. That's fine at this size.
- **"Paid" means a person said so.** Gloslate can't see Venmo, so the person who got the money confirms it, or it confirms itself after three days. Either side can question it.
- **Receipt reading depends on the photo.** Long or faded receipts can lose a line, so every item can be edited.

## Run it locally

You need Ruby 3.3.6, PostgreSQL 16, libvips and Node.js 22.

```bash
cd api
bundle install && bin/rails db:prepare
bin/rails s                          # API on http://localhost:3000
bin/rails test

cd ../mobile
npm install
EXPO_PUBLIC_API_URL=http://<your-ip>:3000 npx expo start
npm run typecheck && npm run lint && npm test
```

More in [`docs/running.md`](docs/running.md) and [`docs/deploy.md`](docs/deploy.md).

<details>
<summary>Folder layout</summary>

```
api/
  lib/hometab/ledger/  The money math: plain Ruby, no database
  app/services/        One object per thing the app does
  app/controllers/     App API, staff API, staff console, public pages
mobile/
  src/app/             Screens
  src/lib/             API client, offline outbox, receipt parsing
infra/                 Lightsail setup and CloudFormation
docs/                  Money math, releases, security, decisions, deploy, staff API
```

</details>

© 2026 Chip Mullins. All rights reserved. This repository is shared for review and isn't licensed for reuse.

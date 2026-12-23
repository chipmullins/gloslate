# Running Gloslate

## On your Mac (development)

Prereqs: Ruby 3.3.6, Node 22, PostgreSQL 16, libvips (`brew install vips`), Xcode for the iOS simulator.

```bash
# API
cd api
bundle install            # gems install from vendor/cache, no internet needed
bin/rails db:prepare
bin/rails s               # http://localhost:3000  (codes print in log/development.log)
bin/rails test            # full suite

# First admin for the admin API
bin/rails staff:create EMAIL=you@example.com NAME="Your Name"

# App
cd ../mobile
npm install
EXPO_PUBLIC_API_URL=http://<your-mac-ip>:3000 npx expo start
npm run typecheck && npm run lint && npm test
```

Expo Go runs most of the app. These need a development build (`npx eas-cli build --profile development`):
Sign in with Apple, push notifications, Face ID lock, home screen widgets, on-device receipt scanning.
In Expo Go, receipt scanning falls back to attaching the photo and typing the total.

## Accounts needed for launch

- AWS (us-east-2): one Lightsail server (staging + production, each with its own Postgres), S3 buckets for receipts and PDFs (private), SES (verify tabitat.app, request production access), SNS for SMS sign-in codes, Route 53 for tabitat.app.
- Apple: Team ID, App ID `app.tabitat` with Sign in with Apple, Associated Domains, Push; App Group `group.app.tabitat` (widgets).
- Google Play: developer account ($25), upload key SHA-256 for `assetlinks.json`.
- Expo/EAS: `npx eas-cli init` (sets `extra.eas.projectId`, required for push tokens).
- Google sign-in: OAuth client IDs (iOS, Android, web) → `GOOGLE_CLIENT_IDS`.
- Glofly sign-in: Gloslate's `gfa_…` client ID from Glofly → `GLOFLY_CLIENT_IDS` (see docs/glofly-integration.md).

## Production environment variables (api)

| Variable | What |
| --- | --- |
| `RAILS_MASTER_KEY` | decrypts credentials (never commit `config/master.key`) |
| `TABITAT_DATABASE_PASSWORD` | Postgres password (made on the server, see docs/deploy.md) |
| `ALLOWED_HOSTS` | default `tabitat.app,api.tabitat.app,admin-api.tabitat.app` |
| `PUBLIC_URL` | `https://gloslate.app` (request and invite links) |
| `S3_BUCKET`, `AWS_REGION` | receipts / exports (limited access key on the server, set with `gloslate-keys`) |
| `MAIL_FROM` | `Gloslate <hello@tabitat.app>` |
| `APPLE_CLIENT_IDS`, `GOOGLE_CLIENT_IDS` | ID token audiences |
| `GLOFLY_CLIENT_IDS`, `GLOFLY_ISSUER`, `GLOFLY_REDIRECT_URIS` | Sign in with Glofly: client ID (empty = off), issuer (default `https://api.glofly.app`; dev `http://localhost:4000`), allowed return addresses |
| `APPLE_TEAM_ID`, `ANDROID_CERT_SHA256` | universal links (`/.well-known/...`) |
| `EXPO_ACCESS_TOKEN` | optional, for Expo push security |
| `APP_STORE_URL`, `PLAY_STORE_URL` | store links on the website and invite pages ("Coming soon" until set) |
| `SUPPORT_EMAIL` | contact address on Support, Privacy and Terms (default `support@gloslate.app`) |
| `LEGAL_DRAFT` | set to `false` once Privacy and Terms are reviewed, to hide the "Draft for review" notice |

## Before launch (not code)

- Privacy policy and terms pages (App Store requires a privacy policy URL).
- An hour with a fintech attorney to confirm the link-out payment model.
- Gloslate trademark and the tabitat.app domain.

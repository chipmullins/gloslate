# Tests and releases

## Tests

| What | How |
| --- | --- |
| API | 266 tests with about 6,900 assertions across 38 files, run against a real Postgres 16 (December 2026) |
| Money engine | Its own tests with no database: [`ledger_test.rb`](../api/test/lib/ledger_test.rb), [`expense_debts_test.rb`](../api/test/lib/expense_debts_test.rb) |
| Security | Regression tests for what the reviews found: [`security_fixes_test.rb`](../api/test/integration/security_fixes_test.rb), [`security_followups_test.rb`](../api/test/integration/security_followups_test.rb) |
| App | Strict TypeScript, ESLint, and unit tests for money, receipts and Glofly sign-in |

[`ci.yml`](../.github/workflows/ci.yml) runs all of it on every push and pull request.

## Server releases

1. A push to `main` that touches `api/` builds one Docker image. The web app is built into the same image, so the two can't get out of step.
2. **Smoke test.** The workflow starts that exact image against an empty Postgres. It has to migrate, serve the site, serve the web app and one of its script bundles, and keep its background jobs running for 25 seconds. If anything fails, staging never sees it.
3. The image is tagged `:staging`. The server checks for a new one every 2 minutes and updates itself.
4. I promote it by hand. Production gets the same image that ran on staging, not a new build.

GitHub has no access to AWS at any point. The server does the pulling. See [`release.yml`](../.github/workflows/release.yml) and [`deploy.md`](deploy.md).

## App releases

| Workflow | What it does |
| --- | --- |
| [`ota.yml`](../.github/workflows/ota.yml) | Sends a JavaScript-only update to installed apps. Stops if the native code no longer matches the builds people have. |
| [`ios.yml`](../.github/workflows/ios.yml) | Builds the iPhone app |
| [`android.yml`](../.github/workflows/android.yml), [`play.yml`](../.github/workflows/play.yml) | Build the Android app as an APK or for Google Play |

The server ships before the app update, and new endpoints are added without breaking old ones, because phones update when people open them.

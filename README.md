# Premier League Predictions

Predict Premier League scores with friends, choose a weekly double and follow
the race in global standings and private leagues. The Angular web app works
in a mobile browser or from a home screen shortcut. Express and TypeScript
serve the API, with PostgreSQL storing fixtures, predictions and leagues.

## How to play

1. Open **Predictions**, enter scorelines and choose the match worth 2×.
2. Save your changes. You can revisit unlocked fixtures during the week.
3. Check **Fixtures** for results and **Standings** for weekly and overall
   rankings. Open another player's row to compare revealed picks.
4. Create or join a private league to follow friends. The rulebook explains
   scoring and includes a calculator.

## Gameweek 19 development status

This checkout contains two scoring versions. GW1–18 retain classic scoring.
From GW19 an exact score earns seven base points and a non-exact draw earns
three. The assigned gameweek determines the rules, including after corrections.

| Area | In this checkout | Next revision |
| --- | --- | --- |
| Bonuses | V3 menus, halftime settlement, ten picks per week, up to two per match and Bonus Expert | Bonus performance history |
| Specials | Six specials, locking, refunds and Bonus Boost on both picks | Performance history |
| Standings | Weekly and overall tables, comparisons, trophy points and rank snapshots | Profile history charts |
| Account | Personal records, team insights, trophy cabinet, historical standings and share images | Release rehearsal |

See the [roadmap](docs/roadmap.md)
for thresholds and edge cases. This table describes the source tree. Verify
the deployed revision separately.

### Player profile

Open **Account** on mobile or the username on desktop. Admins can also use
the initials in the header. **All stats** filters results by scoring period.
Open a crest to see its qualification rule and earned weeks. Use the share
icon to preview your player card, results or saved predictions before saving
a PNG or sharing through a supported device. Unsaved edits stay on the page.

[Player metrics](docs/player-metrics.md) covers data sources, scoring, tie
handling and export privacy. The GW19 release uses migrations 001–018.

## Project guide

| Path | Contents |
| --- | --- |
| [Frontend](frontend/src/app) | Angular pages, services, prediction drafts and rulebook |
| [Backend](backend/src) | API routes, scoring, standings, audit events and football sync |
| [Migrations](backend/database/migrations) | Ordered PostgreSQL schema changes |
| [Product](PRODUCT.md) · [Design](DESIGN.md) · [Contributor guidance](AGENTS.md) | Product decisions, visual conventions and verification steps |

For a quick start use [Docker](#local-development-with-docker). For separate
processes use [native development](#native-development). Keep credentials in
your local environment and demo accounts in a disposable local database.

## Local development with Docker

Requirements: Docker Desktop with Docker Compose.

```bash
cp .env.example .env
```

Replace `JWT_SECRET` and `DB_PASSWORD` in `.env`, then start the stack:

```bash
docker compose up --build
```

- Frontend: http://localhost:4200
- Backend health: http://localhost:3000/api/health
- PostgreSQL: localhost:5432

The `migrate` service waits for PostgreSQL, applies pending migrations, and
idempotently seeds the Premier League teams before the API starts. Source files
are bind-mounted for development reloads. Database data is retained in the
`postgres_data` volume.

```bash
docker compose down
docker compose down -v # Also deletes the disposable local database
```

## Native development

Use Node.js 20 and PostgreSQL 16. Create a root `.env` from `.env.example`, then:

```bash
cd backend
npm install
npm run migrate
npm run db:seed
npm run dev
```

In another terminal:

```bash
cd frontend
npm install
npm start
```

## Database migrations

SQL migrations in `backend/database/migrations` are the only schema authority.
They are forward-only, ordered by filename, transactional, checksum-verified,
and tracked in the `schema_migrations` table. Application startup checks that
all migrations are applied; Sequelize does not create or alter tables.

From `backend`:

```bash
npm run migrate          # Apply pending migrations to a fresh/tracked database
npm run migrate:status   # Show applied and pending migrations
npm run db:seed          # Idempotently update team reference data
```

Never edit a migration after it has been applied. Add a new numbered migration
for every schema change.

### Adopting an existing database

The first migration run intentionally refuses an existing database without
migration history. Preserve production data with this process:

1. Back up the database:

   ```bash
   pg_dump "$DATABASE_URL" --format=custom --file=premier-league-backup.dump
   ```

2. Check that the backup file exists and is non-empty.
3. Point the backend environment at the existing database.
4. Validate and record the current schema baseline:

   ```bash
   npm run migrate:baseline
   npm run migrate:status
   ```

The baseline command validates required tables and columns. It records the
baseline without running schema SQL or changing users, fixtures, results,
predictions, points, leagues, or memberships.

### Development-only reset

```bash
NODE_ENV=development DB_NAME=premier_league_predictions_dev npm run db:reset
```

Reset is rejected unless `NODE_ENV=development` and the database name ends in
`_dev` or `_test`. It must never be used against hosted data.

## Football data sync

Fixtures, kickoff times and scores can be pulled from
[football-data.org](https://www.football-data.org). Register for a free token
and put it in `.env` as `FOOTBALL_API_KEY`.

The following jobs share one provider adapter.

| Job | What it does | When it runs |
| --- | --- | --- |
| `teams` | Links competition clubs to our team rows, creating promoted sides | On demand |
| `schedule` | Keeps the current gameweek plus `FOOTBALL_SYNC_GAMEWEEK_HORIZON` ahead in step with the provider | Weekly, and shortly after boot |
| `results` | Marks kicked-off fixtures live from the clock, then records final scores and scores predictions | Every `FOOTBALL_SYNC_RESULTS_INTERVAL_SECONDS` |
| `verify-results` | Rechecks a newly final score after a short delay, applies corrections, and rescores predictions | Every `FOOTBALL_RESULT_VERIFICATION_INTERVAL_SECONDS` |
| `reconcile` | Settles matches the results poller never saw finish, for instance while the app was down | Hourly |
| `h2h` | Caches previous meetings for fixtures still open for predictions | Daily, and shortly after boot |

### GW19 weekly saves

Apply all pending migrations through 018 before starting the updated API. Migration 014 stops for
review if existing weeks exceed the limit or contain Insurance or Twin Boost.
It preserves prior single-pick awards and keeps the legacy fields inactive.

Confirm picks in the drawer, then use **Save changes**. A swap saves both
matches together. Locked picks count toward ten. Cancelled and postponed
fixtures release their slots. A regular double or Triple affects match points
only. Bonus Boost doubles each successful pick on one fixture.

### Weekly trophies and ranking history

Migration 015 derives weekly trophies from settled results. GW1–18 awards
carry zero points. From GW19, all four trophies can add 12 points together.
Use `weekly_scores.total_points` for tables. It already includes trophy points.
Fixture scores remain separate. The [roadmap](docs/roadmap.md) lists thresholds
and the rules for Second Chance, pending halftime data and corrections.

Migration 016 records the first global table when a week closes. The signed-in
player can request `GET /api/predictions/history` for original and revised ranks.
Weeks that were complete before the migration are marked reconstructed with
no original timestamp. A later score correction updates the revised table.

Migration 017 refunds a standalone 2× immediately on postponement. Moving an
unplayed fixture to another gameweek keeps the primary predicted score and
releases the original week's allocations. The new week publishes its own menu.
A kickoff change within the same week preserves picks unless postponed.
Twin Double keeps its existing locked-leg rules.

Run the SQL regressions from `backend` with psql connected to an empty,
fully migrated disposable database. Each test rolls back its fixtures.

```sh
psql -X -v ON_ERROR_STOP=1 -f tests/sql/weekly-awards.sql
psql -X -v ON_ERROR_STOP=1 -f tests/sql/fixture-refunds.sql
```

### Scores are only written at full time

Migration 013 records a verified halftime split from final match responses.
There is no dedicated halftime poll. Only linked Premier League fixtures
can offer a half-based choice. If the split is missing, available points
settle immediately and the affected bonus stays pending. Reconciliation
and schedule sync can fill missing splits against a matching final result.

A score in this app means the match is over, so nothing records a running
score. That shapes the polling:

- **Kickoff** moves a fixture to live using the clock alone. No API call is
  involved, so predictions lock and the UI shows the match in progress for
  free.
- **While the match is played** the provider is not contacted at all.
- **From `FOOTBALL_FINISH_WINDOW_START_MINUTES` after kickoff** the poller
  starts looking for a final result, and stops once the match is final or
  `FOOTBALL_FINISH_WINDOW_END_MINUTES` passes.
- **Full time** writes the score, flips the fixture to finished and scores its
  predictions in one step.
- **Delayed verification** reads that final score again after
  `FOOTBALL_RESULT_VERIFICATION_DELAY_SECONDS` (about one to two minutes by
  default). If the provider amended it, the fixture and all awarded prediction points are
  corrected. The pending verification is stored on the fixture, so a restart
  cannot lose it.

One request covers every match that kicked off in the same window, because the
provider returns a competition's matches by date. A ten-match Saturday
therefore costs the same as a single match, and a typical matchweek settles in
well under fifty requests against a limit of ten per minute.

Run any job by hand, against any competition the token covers:

```bash
npm run sync -- schedule --dry-run          # preview, writes nothing
npm run sync -- teams
npm run sync -- schedule
npm run sync -- results
npm run sync -- verify
npm run sync -- schedule --competition CL --dry-run   # Champions League
```

Admins can also trigger a job over HTTP and read the audit trail:

```
POST /api/admin/sync/:job    body: { "dryRun": true }
GET  /api/admin/sync/runs
```

Every run, manual or scheduled, is recorded in the `sync_runs` table with
counts, warnings and any error.

### Head to head

Prediction cards that are still open show five small dots, one per previous
meeting between the two clubs, oldest on the left. Tapping them opens the
record and the five dated results.

The data is cached rather than fetched per view, which matters because a
pairing is read by every user who opens the gameweek but only changes when the
two clubs meet again:

- The `h2h` job fills the cache for open fixtures, one request per pairing.
- Finishing a fixture drops that pairing's row, so it is refetched before the
  clubs next meet.
- The page reads `GET /api/fixtures/head-to-head/gameweek/:gameweek`, one
  request for the whole gameweek, always served from the database.

Two provider quirks are worth knowing. Its `limit` parameter is a lookback
over recent matches rather than a count of meetings, so asking for five can
return fewer than exist; we ask wide and keep the newest five. And its
`aggregates` block has been seen disagreeing with the matches it ships
alongside, so the record is computed from the meetings themselves.

Some pairings legitimately have no history: the archive reaches back about five
years, so newly promoted clubs return nothing. Those cards simply show no dots.

### What the sync will not do

Played football is never rewritten, so a synced season cannot disturb finished
gameweeks or the points already awarded for them:

- A fixture with a final score is never modified, and its predictions are never
  rescored.
- No score is ever written before full time, not even a half time score.
- Gameweeks behind the provider's current one are left alone.
- Matches already played are not imported at all unless you pass `--backfill`.
- A fixture you entered by hand is adopted rather than duplicated, matched on
  its two clubs, after which the provider keeps its kickoff time accurate.
- Postponements and cancellations are reported as warnings for you to act on
  rather than applied automatically.
- Clubs keep our names, three-letter codes and local logo files; the sync only
  stamps the provider's id onto them.

Scheduled jobs stay off until `FOOTBALL_SYNC_ENABLED=true`. The CLI works
either way, which makes a dry run the safe way to see what a job would do.

## Deploying

Before upgrading, pause writes and sync, verify the migration ledger and take
a restorable backup. Each migration commits separately. If an upgrade stops,
check the ledger and retry with a corrected pending migration. The old API
rejects newer migration entries. To roll back, restore the matching database
and API together, verify totals and reconcile any intervening writes before
reopening traffic.

The backend refuses to start while a migration is pending, so deploys must
migrate before booting. `npm start` does exactly that:

```bash
npm install && npm run build   # build command
npm start                      # start command: migrates, then serves
```

`migrate:deploy` runs the migrator in baseline mode, which covers all three
cases without any thinking at deploy time:

- a fresh database gets every migration applied;
- a database that already has the application tables but no migration history
  is adopted, recording the baseline without rewriting the schema;
- a database that is already tracked simply gets whatever is pending.

These scripts run the compiled output rather than `ts-node`, which lives in
devDependencies and is not available on a production install.

Production uses UptimeRobot to help keep the Render backend awake for scheduled
football syncs. Use the [full production health URL](https://premier-league-predictions-kz0m.onrender.com/api/health)
for the external monitor. In Render’s Health Check Path field, enter `/api/health`.
The endpoint confirms the API responds. Check database connectivity and the
last successful sync separately.

Set `FOOTBALL_SYNC_ENABLED` to true in exactly one environment per
database, since two schedulers on one database will contend for the same
advisory lock and waste the rate limit.

The frontend's API URL is baked in at build time. Vercel picks the right one
by itself through the `vercel-build` script: production deploys build the
`production` configuration, and every preview branch builds `staging`, which
points at the staging API. Neither needs a dashboard setting, though a build
command configured in the Vercel project would override it.

Production browsers use same-origin `/api`. Vercel forwards these requests
to the production Render service via `frontend/vercel.json`. Check
[`/api/health`](https://premier-league-predictions-pi.vercel.app/api/health)
for JSON through Vercel. Preview builds still call staging directly, but
manually calling the preview's `/api` route reaches production. Keep preview
proxy checks read-only.

### Staging

`render.yaml` describes a staging backend only. Production was created through
the dashboard, and a blueprint that also described it could reconcile settings
on a live service, so it is deliberately left out until staging has proven
itself.

Setting it up once:

1. Branch the production database in Neon. The branch starts as a copy, so
   staging exercises real users, predictions and fixtures without any risk to
   them.
2. In Render, apply the blueprint and set the three secrets it leaves empty:
   `DATABASE_URL` pointing at the Neon branch, `JWT_SECRET`, and
   `FOOTBALL_API_KEY`.
3. Confirm the host Render assigns matches
   `frontend/src/environments/environment.staging.ts`, and correct it if not.
4. Point an uptime pinger at `/api/health` every five minutes, otherwise the
   free instance sleeps and the results poller misses kickoffs.

On first boot the migrator adopts the branched database: it records the
baseline without rewriting the schema, then applies the migrations the branch
adds. Nothing has to be reset by hand.

Before letting a sync write anything, read what it would do. Instances without
shell access, which includes Render's free tier, cannot run the CLI, so trigger
the dry run over HTTP with an admin token instead:

```bash
curl -s -X POST "$HOST/api/admin/sync/schedule" \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"dryRun":true}'
```

The same call without `dryRun` writes, and `GET /api/admin/sync/runs` reads the
audit trail. Where a shell is available, `npm run sync:prod -- schedule
--dry-run` does the same thing.

`FOOTBALL_SYNC_ENABLED` should stay true in exactly one environment per
database. Staging and production also share one API token, so enabling the
scheduled jobs in both would spend a single rate limit budget twice.

## Environment variables

- `JWT_SECRET`: required long random signing secret
- `DATABASE_URL`: hosted PostgreSQL connection string, or use the `DB_*` values
- `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`
- `PORT`: backend port, defaults to `3000`
- `NODE_ENV`: `development` or `production`
- `FOOTBALL_API_KEY`: football-data.org token, required for any sync
- `FOOTBALL_SYNC_ENABLED`: run the scheduled jobs, defaults to `false`
- `FOOTBALL_COMPETITION`: competition code the jobs use, defaults to `PL`
- `FOOTBALL_SEASON`: season start year, blank means the provider's active season
- `FOOTBALL_SYNC_GAMEWEEK_HORIZON`: gameweeks kept ahead, defaults to `3`
- `FOOTBALL_SYNC_RESULTS_INTERVAL_SECONDS`: results poll interval, defaults to `300`
- `FOOTBALL_FINISH_WINDOW_START_MINUTES`: minutes after kickoff before polling
  for a final result, defaults to `95`
- `FOOTBALL_FINISH_WINDOW_END_MINUTES`: minutes after kickoff to give up and
  leave it to reconcile, defaults to `240`
- `FOOTBALL_SYNC_H2H_CRON`: when the head to head cache tops up, defaults to
  `40 5 * * *`
- `FOOTBALL_H2H_MAX_REQUESTS_PER_RUN`: pairings fetched per run so a cold cache
  spreads over several runs, defaults to `15`

If your machine routes traffic through a TLS-inspecting proxy, containers need
its root CA or every API call fails with `unable to get local issuer
certificate`. Put the mount in a `compose.override.yaml`, which is gitignored.

## Mobile browser checks

From `frontend`, run `npm run test:mobile` for a WebKit startup check with
three touch sessions. Use `npm run test:mobile -- chromium` for Chromium.
This checks browser startup and touch input independently of the app.
The runner looks for a local Playwright install or the Codex desktop runtime.
For a standalone setup, install Playwright locally with
`npm install --no-save --package-lock=false playwright` and install the matching
browser with `npx playwright install webkit`.

Use `withMobileBrowser` from `frontend/scripts/mobile-browser.cjs` for local
mobile previews. Reuse the browser for each set of checks. On macOS, launch
from a desktop terminal or an approved desktop session. The driver starts
WebKit through its bundled wrapper so the correct frameworks load.
Opening Playwright.app directly can cause a missing WebKit symbol at startup.

### Admin bonus menus

Migration 018 protects fixtures with saved bonuses and records the first pick going forward, even if later cleared. It cannot recover picks removed before migration. Under Admin → Bonus menus, review a replacement for one open fixture and confirm to publish. The server recalculates the preview, checks the deadline and saved picks again, and records the old and new choices in the audit log.

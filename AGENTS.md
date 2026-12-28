# Working on PL Predictions

Read [PRODUCT.md](PRODUCT.md), [DESIGN.md](DESIGN.md) and the [roadmap](docs/roadmap.md) before changing gameplay or interface behaviour. The roadmap separates proposed revisions from the earlier GW19 implementation. Check the current code before estimating work.

## Shared development skills

The optional tools in `.agents/skills` are for contributors. They run independently of the app build and deployment. Restart your agent after checkout to refresh discovery. If a personal copy is also installed, select the project path for reproducible results.

- [Impeccable](https://github.com/pbakaus/impeccable) 4.13.21 covers interface critiques and polish. Its launcher may fetch a platform engine on first use. Keep downloaded engines and personal hooks local.
- [UI/UX Pro Max](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) contains the project's existing design reference snapshot. Search it with Python 3, for example `python3 .agents/skills/ui-ux-pro-max/scripts/search.py "mobile accessibility" --domain ux`.
- [Superpowers](https://github.com/obra/superpowers/tree/522986dabe61efd8bee711a6ffe30df679cf6195/skills) includes planning, debugging, testing, verification and review skills. Each skill lives in its own subdirectory.

Each package includes its upstream license. Review upstream changes and update the snapshots separately from gameplay releases. Keep credentials, remote access tools and user-level configuration outside the repo.

## Project layout

- Angular screens and services live in `frontend/src/app`. Shared SCSS lives in `frontend/src/styles`.
- The Express API lives in `backend/src`. Start with `services/scoring.ts`, `models/Prediction.ts`, `services/specials.ts`, `services/bonuses` and `services/standings.ts` for gameplay.
- Football mapping belongs in `integrations/football`. Reuse the existing result, verification and reconciliation jobs in `services/football`.
- Follow the [README](README.md) for setup and deployment. Keep local secrets, real credentials, screenshots of private accounts and dummy database contents out of commits.

## Change boundaries

For new features, agree on rules and review clickable designs before app implementation. Keep prototype data separate from live services. Preserve unrelated worktree changes. Push and deploy only when requested.

See [Player metrics](docs/player-metrics.md) before changing profile statistics or exports. Use the assigned fixture gameweek for scoring. Protect classic results with regression cases. Enforce deadlines, allocation limits and access checks on the server across every write path. For GW19 saves count both bonus tiers, including locked picks. Validate swaps as one transaction. Use weekly_scores for standings. Keep trophy points separate from fixture results. Preserve dated rank observations across corrections. Preserve the distinction between missing data and zero.

Use ordered SQL migrations in `backend/database/migrations`. Check the migration ledger before an upgrade and leave applied migrations intact. Use disposable local databases for rehearsal. The automated unit suite alone does not exercise PostgreSQL triggers.

## Verification

| Working directory | Command | Coverage |
| --- | --- | --- |
| backend | `npm test` | Vitest regression suite |
| backend | `npm run build` | TypeScript compilation |
| frontend | `npm test -- --watch=false --browsers=ChromeHeadless` | Angular tests with Chrome installed |
| frontend | `npm run build` | Angular production build |
| frontend | `npm run test:mobile` | WebKit startup and touch smoke check |

Run both `backend/tests/sql/weekly-awards.sql` and `backend/tests/sql/fixture-refunds.sql` in an empty migrated disposable PostgreSQL database for changes to scoring, rescheduling or rank history.

For UI changes also exercise the actual flow with a normal player and, where relevant, an admin. Check both themes, narrow screens, keyboard focus, safe areas, saving, reload and failure recovery. For scoring changes compare fixture, week, standings and comparison totals. Report what ran and what remains unverified.

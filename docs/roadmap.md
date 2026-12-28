# Product roadmap

## GW19 release

Stages 1–4 are implemented. The fixture refund and admin access fixes passed local verification. Production checks remain outstanding. These stages supersede the earlier phase notes below. Keep GW1–18 points unchanged and use only free football data this season.

### Stage 1 · V3 and halftime settlement

Migration 013 stores a nullable pair of halftime goals and flags missing splits separately from outstanding scoring work. Linked Premier League fixtures can receive one half-based option at most. Other competitions and manual fixtures use full-time options. Existing menus stay frozen. The V3 generator blends verified current results with the previous season's league timing baseline (452 of 1,045 goals in the first half).

The regular final result and verification responses supply both scorelines. Missing halftime scores leave affected bonuses pending while available points settle. Hourly reconciliation can retry recent missing splits. A schedule sync also fills missing historical splits when both final scores match. A halftime-only correction triggers recalculation from GW19. Missing splits do not prevent next-week publication.

### Stage 2 · Bonus picks and specials

Migration 014 retains the previous constraints on inactive legacy fields. The two active tiers are independent of the special. The weekly save takes a player lock, checks the changed rows against the saved picks and frozen menus, and validates the merged week. A deferred database check protects the final allocation across write paths.

For trophies, sum `bonus_hits` for correct picks and `base_bonus_points` for their value before Boost. Both fields derive from the awarded points and distinct positive tiers. A single hit is worth less than the sum of both tiers. Corrections recalculate both fields automatically.

- Use V3 with at most one half-based condition among each fixture's three options. This limits the menu, not the player's weekly allocation. Review home and away scoring patterns during calibration.
- Give each player ten optional picks per gameweek regardless of fixture count. Each fixture still offers three shared choices. Select up to two distinct choices per match. Each pick costs one slot regardless of tier, success or boost. Preserve per-fixture deadlines and return slots for cancelled or postponed fixtures.
- Retire Insurance and Twin Boost. Keep Triple, Twin Double, Sniper, Precision, Second Chance and Bonus Boost. One special per gameweek, each available once for GW19–38.
- Bonus Boost doubles the selected fixture's total successful bonus rewards. A +2 and +3 can earn 10 together. Regular 2× and Triple only multiply match points.
- Use Option B. Keep the bottom drawer open while selecting up to two bonuses. Confirm the fixture's picks together into the gameweek draft. Closing without confirmation discards drawer edits. Save changes persists the week.
- Show a remaining-picks counter and a last-pick notice. At ten picks, offer an explicit swap. Choose an unlocked pick to remove, review both choices and confirm the replacement together. Cancelling preserves the original allocation. Keep locked picks unavailable. Validate the final allocation on the server across pending edits, locked picks and concurrent saves.
- Add first- and second-half goal minimums and maximums, more goals in a specified half, goals in both halves, a specific team scoring in both halves, halftime draw, halftime leader and a specific half finishing goalless. Treat a half with at most zero goals as the same condition as that half finishing goalless. Equal halves satisfy neither more-goals option.
- Keep first team to score, bookings, corners and shots out of generation pending reliable free coverage. Extend generation, calibration, compatibility checks, settlement, corrections, rules, tour and calculator together. Never interpret missing data as a 0–0 half.

The local football-data.org check through GW17 of 2026–27 returned halftime and full-time scores for 170 of 170 finished PL fixtures. Both teams scored in the first scoring half in 42 fixtures, so the order was unknowable from split scores. The sampled match detail and round responses lacked event and team statistics. Store the halftime split from normal result sync. For regulation matches subtract halftime from full time by team, excluding extra time and penalties.

### Stage 3 · Weekly awards and historical ranks

Migration 015 computes progress from finished predictions after match scoring completes. A week closes once at least one match has finished and all nondeferred fixtures have settled. Second Chance uses the higher scoring line, with the primary winning ties. A missing halftime split on a selected half-based pick holds that player’s Bonus Expert until verified. Other awards settle immediately. The weekly score view adds trophy points once, leaving fixture points unchanged.

Migration 016 reconstructs earlier standings and stores the first observed global rankings for each newly settled week. Positive points qualify for rank. Ties follow username then player ID. Weekly totals cover the assigned week. Overall totals include all earned points through that week, including earlier partially played rounds. A missed week has no weekly rank. Results are ranked before any display limits. Reopening a week hides it from history until settlement, preserving any original observation.

The authenticated history endpoint returns only the current player’s awards, revised scores and ranks, original scores and ranks, observation time and source. Historical recognition has zero point value before GW19.

Backfill eligible trophies as history only for GW1–18. From GW19 collect every qualifying trophy and sum all its rewards once per settled week. Sharpshooter and Bonus Expert earn 5 points together. Perfect Ten also qualifies for Oracle, so collecting all four earns 12 points. Keep thresholds fixed for short and long weeks. The agreed thresholds are below.

| Trophy | Minimum per gameweek | Points |
| --- | --- | --- |
| Sharpshooter | 4 exact scores | 3 |
| Oracle | 8 correct outcomes | 2 |
| Perfect Ten | 10 correct outcomes | 5 |
| Bonus Expert | 7 correct bonus picks and 9+ base bonus points before Bonus Boost, available from GW19 | 2 |

Count each fixture once for accuracy and each correct pick once for Bonus Expert. Multipliers do not increase counts. With Second Chance, use the prediction that earned the match points, including the backup if it wins. Never count both. Re-evaluate corrected weeks without duplicate rewards. Store achievement points separately from match totals and include them once in global and league tables.

### Stage 4 · Profile and sharing

Account opens the player overview, statistics, team insights, trophy cabinet and share previews. The profile endpoint combines the signed-in player’s saved picks with Stage 3 history and their current global position. Statistics are derived on demand. See [Player metrics](player-metrics.md) for definitions, eligibility and tie handling. PNG previews cover a player summary, a settled result sheet and saved predictions. Upcoming picks trigger a warning before export.

### Stage 5 · Release checks

- [x] Rehearse a fresh install and upgrade from migration 007 through 017. Verify classic totals, corrections, bonus publication, weekly saves, standings and profile privacy locally.
- [x] Test moving an upcoming fixture into a week with a locked 2× or ten bonus picks. Preserve the score prediction, release the moved fixture’s weekly allocations and verify that sync and subsequent saves succeed. Cover direct moves and postponed fixtures returning in a different week.
- [x] Recheck current account and role on privileged requests. Test that revoked admins and deleted accounts lose admin access while their old login tokens remain unexpired.
- Keep the existing admin audit feed for GW19. Single-prediction events can show the 2× flag before kickoff. Revisit this before adding more admins.
- [ ] Confirm manual sign-off, review the release diff against current main and exclude local tools, credentials and temporary test data. Run builds and tests on the exact release files.
- [ ] Before triggering auto-deploy, verify the production migration ledger, Neon restore point and recovery plan. Check migration 014 for retired selections or weeks above ten picks. Confirm the production backend runs `npm start` and only one scheduler is enabled.
- [x] Rehearse recovery with writes and sync paused. Each migration commits separately. The previous API refuses to start if the ledger contains newer migrations, so a Git revert alone cannot restore service. Prepare a forward fix or restore the matching database and API together, accounting for any writes since the restore point.
- [ ] Roll out the API first, verify migrations through 018 and check `/api/health` before releasing the frontend.
- [ ] Verify sign-in, saved predictions and doubles, GW1–18 totals, standings and native image sharing on iPhone over HTTPS. Check GW19 menus after the first successful sync following GW18 settlement. Confirm a repeat sync preserves the menus.

## Earlier build · Gameweek 19 scoring and specials

Phase 1 protects classic scoring for GW1–18, including late corrections and full recalculations.

Phase 2 adds migration 008. PostgreSQL derives each fixture’s scoring version from its assigned gameweek. Changing kickoff or correcting a result keeps the same version. Moving a finished fixture across the GW18/19 boundary changes its version and recalculates its predictions.

| Match points before the weekly 2× | GW1–18 | GW19–38 |
| --- | --- | --- |
| Correct winner | +1 | +1 |
| Correct draw | +2 | +1 |
| Correct signed goal difference, including draws | +2 | +2 |
| Each team’s goals predicted correctly | 0 | +1 |
| Exact score | +4 | +2 |

The rows add up. A correct draw earns 4 or 3 points respectively, rising to 8 or 7 for the exact score. Run `npm test -- tests/classic tests/scoring-version` from `backend` to check both versions.

Apply the migration before starting the updated backend. It leaves stored points unchanged. If GW19 or later has already been scored under the old rules, run the admin points recalculation after upgrading.

### Phase 3 · Shared bonuses

Migration 009 stores a shared menu on each fixture. From GW19, a successful results, verification, reconciliation or schedule sync publishes three choices per open fixture after every active fixture in the preceding gameweek has settled. Confirmed postponements and cancellations do not block the round. Incomplete scoring is retried. A missing previous week or delayed result keeps the menu closed. A fallback for overlapping rounds remains undecided. The service never opens picks after kickoff or the prediction deadline.

The gameweek fixtures endpoint returns `bonusMenu` with a model version, publication time and choices, or `null` while unavailable. A choice has a kind, points, estimated probability and any applicable side or threshold. Corrections and repeat syncs preserve published picks. Replacing a team clears the menu for the new pairing. Late imports receive their own choices on the next eligible sync.

The forecast uses completed earlier rounds from the same competition. For the 2026–27 Premier League it uses the saved 2025–26 league totals, with eight matches of prior team form and four of league averages. Promoted clubs inherit the pooled rates of the relegated clubs. Refresh the historical totals before a new season. Other competitions start with neutral rates. No extra provider calls are required.

The generator prefers estimated chances of 60–80% for +1, 32–50% for +2 and 18–30% for +3. It widens those bands if necessary and moderates extreme estimates only when no compatible trio exists. The weekly selection discourages repeats. Run `npm test -- tests/bonus` from `backend` to check forecasts, choices and publication.

### Phase 4 · Regular bonus picks

Migration 010 adds a single optional bonus to each prediction. Choose or clear it under the score in Predictions and use Save changes. Both scores are required to create a prediction. A bonus can be edited by itself on an existing prediction. The earlier of kickoff and the deadline locks the pick. Opponents see it after kickoff. A confirmed postponement keeps the pick private and allows moving the weekly double.

The predictions API accepts `bonusPick` as the published tier 1, 2 or 3. Omit it to preserve the current selection, or send `null` to clear. The app sends `bonusPublishedAt` with a change to check for an outdated menu. The server checks the stored condition against the final score. A hit adds the tier once, even on a missed score prediction. A miss costs nothing. `points` includes `bonusPoints`, so totals must sum only `points`. Result corrections replace both values. A replacement pairing or reassignment to classic scoring clears the bonus.

### Phase 5 · Specials

Migrations 011 and 012 store specials and handle refunds. Each player can use each special once across GW19–38 and choose one special per gameweek. Open Specials beside the gameweek to check reserved and used picks. Switching warns before replacing the previous choice. Cancelling fixture selection keeps the old pick. Save changes confirms scores, bonuses and allocations together.

| Special | Effect |
| --- | --- |
| Triple | Upgrade the weekly 2× to 3× on one match |
| Twin Double | Apply 2× to two different matches |
| Insurance | Bring match points up to a minimum of 3 after multiplication |
| Sniper | Add 6 for an exact score |
| Precision | Add 4 for the correct signed goal difference |
| Second Chance | Keep the better of two distinct predictions and apply the multiplier once |
| Bonus Boost | Double one bonus reward |
| Twin Boost | Choose two different bonuses on one match and earn each independently |

The last six can share a fixture with the regular 2×. Extra rewards are never multiplied by the regular 2×. Each Twin Double target locks separately. After either locks, the player can only move the remaining allocation. If it is postponed or cancelled, the player can move it until the last alternative locks. Otherwise the special returns to inventory and the locked fixture keeps its ordinary 2×. The sync, inventory and save paths check for expired allocations.

### Phase 6 · Rules, calculator and GW19 tour

Signed-in players can open Rules from the book icon or the mobile Account menu. Header controls stay right-aligned in this order — installation help, rulebook, theme, then Account for mobile admins. Installed apps omit installation help. Players keep Account in the mobile bottom bar.

Predictions and Fixtures use the selected gameweek. The weekly leaderboard uses its selected week. Other pages use the active gameweek when available. Switch between classic and GW19 rules inside the guide. The calculator uses the displayed rules, shows an optional breakdown and never saves predictions or spends a special.

The first visit to a populated GW19–38 Predictions screen after GW19 becomes active or its bonuses are published starts a five-step tour. Opening it records the account ID in local browser storage, so each account sees it once per browser profile. With storage blocked, this lasts until reload. Replay the tour from the GW19 Start tab. The final example can be carried into the calculator. Activation effects stay in Predictions.

## Admin bonus regeneration · Local testing

Admins can preview a different set of +1, +2 and +3 choices for one fixture using the existing forecast. Confirmation publishes the same set for everyone and records the change in the audit log. The API rechecks eligibility when publishing and rejects changes after the first saved bonus pick, including boosted picks, or when predictions lock. Players see refreshed menus after a stale save and must review their picks again. Migration 018 preserves the first saved bonus even after removal.

## Future UX · Points and predictions after kickoff

Explore opening Predictions before the first kickoff and showing current gameweek points once play starts. Test a second tab for next week's picks while keeping all unplayed current fixtures easy to find and edit until their individual deadlines. Include overlapping gameweeks, postponed matches and weeks with more than ten fixtures in the prototype. Keep the current landing page until the design is agreed.

## Later · First team to score and additional match statistics

Defer first team to score until an ordered, corrected event feed is available. Keep football-data.org as the primary provider. No paid subscription this season.

The [API-Football free plan](https://www.api-football.com/pricing) test returned a 100-request daily limit. Both GW17 and completed-match queries for the 2026–27 Premier League returned a plan restriction allowing season start years 2022–2024. A single 2024–25 match returned goals, cards, corners and shots. The multi-ID query was restricted. Historical data may help with offline analysis, but cannot settle current picks. Check API error fields even on HTTP 200. Revisit season access, own goals, scoreless matches, team mapping, corrections and usage terms before enabling new conditions.

## Next season · iOS and Android launch for 2027/28

Target both stores before opening weekend while keeping the web app available. Start with [Capacitor](https://capacitorjs.com/) so all three clients share the Angular screens, Express API, scoring logic and database. Keep ads separate from launch.

| Target | Milestone |
| --- | --- |
| Through January 2027 | Stabilise GW19, gather feedback from friends and identify the mobile tasks they repeat most often. |
| February–March | Design opt-in kickoff reminders and results notifications. Review analytics, privacy, data retention and [account deletion](https://support.google.com/googleplay/android-developer/answer/13327111?hl=en) in the app and on the web. |
| April–May | Build and test the first iOS and Android versions. Prove sign-in, secure session storage, score entry, safe areas, back navigation, league links and PNG sharing on both platforms. Hide browser installation prompts and add notification preferences and optional haptics. |
| June | Run TestFlight and Google Play closed testing on real devices. Recruit 15–20 friends and check the [Play testing requirements](https://support.google.com/googleplay/android-developer/answer/14151465?hl=en) for the publishing account before scheduling production access. |
| July | Confirm rights to branding, club crests and data. Prepare signing, privacy disclosures, screenshots and reviewer access. Submit both builds with time for [review](https://developer.apple.com/app-store/review/guidelines/) and fixes. |
| August | Roll out gradually before kickoff, monitor crashes and save failures, and keep the web app available throughout. |

Budget roughly 16–26 engineering days and allow at least 4–6 weeks for delivery, testing and reviews. Revisit the estimate after the device trial. Allow US$124 in first-year developer fees ([Apple](https://developer.apple.com/help/account/membership/program-enrollment) US$99 annually and [Google Play](https://support.google.com/googleplay/android-developer/answer/6112435?hl=en) US$25 once), excluding infrastructure. Recheck prices and store rules before enrolment.

Consider widgets, Live Activities, biometric unlock and screenshot sharing prompts after launch.

## Later · Advertising and sponsorship

Explore a clearly labeled mock sponsor banner away from prediction and navigation controls. Review data rights, public content, consent, site eligibility and traffic before considering web AdSense. Evaluate native AdMob test units separately if iOS and Android apps launch. No live ads in GW19.

## Lowest priority · Season comparison

The existing comparison shows one gameweek at a time. Add a single list for Gameweeks 1–38 showing both players’ points for each week side by side. Distinguish weeks that have not been played from completed weeks with zero points. Confirm the details with players before implementation.

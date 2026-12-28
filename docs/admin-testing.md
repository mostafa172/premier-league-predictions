# Admin and player release checklist

Open [Admin](http://127.0.0.1:4280/admin) as admin@example.invalid and [Fixtures](http://127.0.0.1:4280/fixtures) as alex@example.invalid in a separate browser profile. Use disposable local data. Refresh the player page after each save unless testing a stale page. Record the gameweek, fixture, and any failed step. Boxes are for your own run.

## Access and navigation

- [ ] Sign in as admin. Open all five tools, return to Admin, then reload a deep link. The correct tool should load.
- [ ] As Alex, check that Admin, Add, Edit and Delete are absent. Paste an admin URL. No admin data or controls should appear.
- [ ] Skip or finish the GW19 tour. Reload and sign back in with the same account. It stays closed. A fresh browser profile can show it again.
- [ ] Repeat the main actions on a narrow phone and desktop in both themes. Check focus with Tab, button readability, and that bottom navigation leaves actions accessible.

## Fixtures

- [ ] Start a new fixture. Try blank fields and identical teams. Saving should be blocked. Pick two different teams and verify the preview. Cancel and check that neither account sees a new fixture.
- [ ] Create a future match outside the current gameweek. You should return to the chosen week. Alex should see the correct teams and local kickoff there.
- [ ] Edit the time, cancel, then repeat and save. Only the saved change should reach Alex. Reload to verify persistence.
- [ ] On a disposable match, try Finished with no scores, one missing score, a negative score, a decimal and 21. Each should block saving. Two zeroes should count as a completed draw.
- [ ] Save a 2–0 result. Both accounts should see Finished and the same score. Alex should no longer be able to edit a prediction. If scored, compare the points breakdown with the calculator and standings.
- [ ] On a separate disposable fixture with no picks, cancel Delete and verify it stays. Confirm Delete and check it disappears for both accounts.

## Import fixtures

- [ ] Choose Premier League and check automatic gameweek assignment. Switch to a cup and choose the target week. Test date and team filters, no matches and a retry. Results should come into view on mobile.
- [ ] Select all, deselect one, review and go back. Verify the selection. Alex should see no new matches yet.
- [ ] Confirm one match. Check teams, date, competition and week as Alex. Search again and check that the same match cannot be imported twice.

## Bonus menus

- [ ] Check the week, counts, protected reasons and Player view. Compare published +1, +2 and +3 options with Alex’s prediction screen.
- [ ] Regenerate an editable menu. Try another and cancel. Alex should still see the original choices. Verify the published version has not changed.
- [ ] Preview again, open Publish and press Escape. Focus should return to Publish. Confirm on a second attempt. Check the new version, refreshed player choices and audit history.
- [ ] Before publishing a further change, have Alex enter a score and select an old bonus without saving. Publish as admin, then save as Alex. The stale choice should be rejected and the typed score retained.
- [ ] On another editable fixture, leave an admin preview open. Have Alex save a bonus first. Admin publication should be blocked. Refresh both windows and check the saved pick and protected state.
- [ ] Check a closed fixture. Neither account should be able to change its bonuses.

## Audit logs and monitoring

- [ ] Find the publication in Audit logs. Check actor, fixture, time and before/after details. Filter by a valid ID, try invalid input, clear filters, show related events and load older events if available. Check for duplicate rows.
- [ ] Open Error monitoring. Refresh, switch only the admin tab offline in DevTools and refresh the panel again. Look for an unavailable state without a misleading zero. Restore connectivity and retry.
- [ ] Verify Alex cannot open either tool. Searching logs and refreshing health should leave predictions and standings unchanged.

## Coverage limits

The browser run used a simulated fixture provider for import writes. Repeat duplicate import, deletion, deadline transitions and final standings checks with representative disposable data before release. A local build does not verify live deployment settings.

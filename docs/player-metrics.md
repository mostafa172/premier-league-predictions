# Player metrics

The app holds one season at a time. The season scope is all assigned gameweeks, with filters for classic GW1–18 and GW19–38. An original ranking uses the players and points observed at settlement. The current ranking uses corrected data. Filters limit the weeks shown. Cumulative global ranks always include the season through the selected week.

## Eligibility and units

GET `/api/predictions/profile` takes the authenticated player ID from the session and returns private, uncached data. Only saved predictions for nondeferred fixtures are included. Upcoming, live and scoring-pending matches cannot increase performance counts. They remain available for the owner's prediction preview. A completed prediction requires both final scores and completed fixture scoring.

| Measure | Calculation |
| --- | --- |
| Participation | Picks count completed predictions. Gameweeks played count distinct assigned weeks with at least one completed prediction, even at zero points. |
| Points | Sum completed prediction points including fixture bonuses, plus weekly awards once. Active weeks contribute completed matches. Historical trophies are worth zero. |
| Per week | Points divided by gameweeks played, rounded to one decimal place. Empty periods have no average. |
| Best and lowest gameweek | Maximum and minimum revised weekly total among settled, played weeks. Include zero scores and show every tied week. |
| Best match | Highest completed fixture score including boosts and bonuses. Ties use earliest assigned week, then kickoff and fixture ID. |
| Most exact | Largest exact count in a settled played week. List all tied weeks. |
| Accuracy | Each of correct outcome, signed goal difference and exact scores divided by completed picks. Outcome compares the sign of home minus away. Margin compares the signed differences. Exact requires both team scores. Exact scores count in all three. Second Chance uses the higher scoring pick and retains the primary on ties. |
| Teams | Count a fixture once under each team. Include fixture points and hits, excluding weekly awards. Sort by the selected count or points descending and then by club name. Never sum across teams for a player total. |
| Bonus hits | Correct individual picks divided by resolved picks. Report missing halftime picks separately. Base points are earned tiers before Boost. |
| Specials | Count unique specials on completed predictions. Gain compares earned points with the primary score including the ordinary double and base bonuses. For Twin Double, treat the first completed target in kickoff order as the ordinary double and attribute the second multiplier to the special. |
| Trophy counts | Count earned weeks per crest, including historical recognition. Points use the actual weekly award. The detail page shows progress for the latest played week. |
| Rank | Positive points only. Sort by points descending, then username and player ID. Movement compares with the table before the latest scored week. Rank history covers all settled weeks from the player's first scored participation, including skipped weeks with no weekly rank. Original numbers are available only for observed snapshots. |

## Sharing

PNG generation happens in the browser. The preview and exported file use the same image. Player cards show season totals, records and crest counts. Result sheets use settled played weeks. Prediction cards contain only the player's own saved picks, including selected bonus tiers and specials. A warning precedes sharing unrevealed picks. No private league, other player's pick, account email or token is included. Only local team art is used. Club names remain visible when artwork is unavailable.

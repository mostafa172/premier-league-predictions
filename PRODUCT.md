# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Football fans play with friends, often on a phone. They compare their own picks and results in group chats. League members follow each other’s progress. Administrators manage fixtures and investigate issues.

## Product Purpose

PL Predictions turns weekly score predictions into a season-long competition. Players can make picks quickly, understand how they scored and see how they compare with friends.

## Positioning

Players choose scorelines and a weekly double. From GW19 players can choose optional bonuses and limited specials. Weekly trophies reward accuracy and successful bonuses. Every fixture has its own deadline.

## Operating Context

Players open Predictions in their browser or from a home screen shortcut. They may enter a whole round together or return midweek. They review settled matches, global standings and private leagues. Share previews prioritize legibility in a group chat.

## Capabilities and Constraints

Keep GW1–18 points unchanged. Use free data this season. See the [roadmap](docs/roadmap.md) for the difference between the existing implementation and these release decisions.

- Players may distribute ten optional picks over a week, up to two per fixture. Each shared menu has three reward tiers and at most one half-based option.
- Use at most one special per week. The regular double affects the scoreline. Bonus Boost affects the successful bonus picks on its fixture.
- Show achievement progress during play. Award all qualifying trophies once when the week settles. Earlier weeks can earn historical recognition without changing scores.
- Keep one prediction history across gameweeks. Label reconstructed rankings and preserve observed rankings when later corrections change the table.
- Players may voluntarily share their own saved picks before kickoff. Warn that recipients will see those picks, show the exact export and let the player cancel. Keep unrevealed rival picks and private league information out of the image.

Account includes personal statistics, global ranking history, a trophy cabinet and optional PNG share previews. Native apps, monetization and admin analytics are future considerations.

## Brand Commitments

Keep the PL Predictions name, striped ball and lightning mark, Matchday and Clean Sport themes, football pitch motif and trophy crests. Use familiar football terms and plain explanations of scoring.

## Production availability

UptimeRobot monitors the production API and helps keep the Render service awake for scheduled fixture and score updates. See the [deployment notes](README.md#deploying) for the health endpoint.

## Evidence on Hand

The Angular app in frontend/src, scoring logic in backend/src and decisions in docs/roadmap.md establish the product context. Sample players and rounds in prototypes are illustrative.

## Product Principles

- Make entering predictions and saving changes easy on a phone.
- Explain each reward separately so totals can be checked.
- Respect fixture deadlines and player privacy.
- Make results easy to compare with friends.

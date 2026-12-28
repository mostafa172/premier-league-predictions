# PL Predictions

## Overview

Players enter scores quickly on a phone, then return to compare results. Keep the fixture, score and next action easy to find. The striped ball and lightning mark identify the app. Use the pitch as a restrained background detail.

## Colors

Use the theme variables in [the token sheet](frontend/src/styles/_tokens.scss). Matchday is dark and Clean Sport is light.

| Token | Matchday | Clean Sport |
| --- | --- | --- |
| `--background` | `#101416` | `#f4f7f8` |
| `--card-background` | `#1b2124` | `#ffffff` |
| `--text-primary` | `#f6f9f7` | `#15263a` |
| `--text-secondary` | `#bdcac9` | `#42566a` |
| `--primary-color` | `#61efbd` | `#00795b` |

Use gold for the regular double and gold, silver and bronze for podium ranks. Pair color with text, icons or shape. Use [special tones](frontend/src/app/components/_special-tones.scss) consistently in the inventory, walkthrough, calculator and fixture states.

Use the base reward to color bonus picks across the drawer, fixture summary and prediction share card. Show +1 in green, +2 in amber and +3 in purple. Bonus Boost doubles the displayed reward while keeping the original tier color.

## Typography

Use Inter Variable with the existing system fallbacks. Body copy uses 1rem and supporting text uses 0.875rem. Reserve 0.75rem for compact labels. Use tabular figures and fixed columns for rank movement and right-aligned points. Centre the unchanged dash.

## Layout

Use the 4px spacing scale, responsive gutters and 75rem content limit. Preserve 44px touch targets. On mobile, keep Predictions at the centre of the bottom navigation. Allow for the raised pencil, save action, keyboard and safe areas. Test at 320px and common iPhone widths.

## Elevation & Depth

Use the existing shadow and focus tokens. Selected doubles have a gold edge and glow. Special activations play on selection and placement. Restored selections retain their state without replaying the animation. Respect reduced motion.

## Shapes

Use the shared 8, 12, 16 and 24px radii. Keep score inputs compact and aligned. Use the rulebook close control across dialogs. Maintain visible keyboard focus without a persistent border after a touch.

## Components

- Keep installation help, rulebook and theme actions in order. Omit installation help in standalone mode. Regular mobile players reach Account through the bottom bar. Admin uses that slot for Admin and keeps Account in the header.
- Centre previous-match form dots. Preserve score input alignment when team names wrap. Use a labelled bottom drawer for bonus selection and confirm edits into the prediction draft. Show remaining picks in the header and drawer. When replacing a pick, keep the new selection visible and collapse unselected alternatives for review.
- Show trophy progress in a collapsible section. Separate earned trophies from fixture points and label their contribution to the displayed weekly total.
- **Profile.** Use the smaller tilted pitch cropped into the player card, personal records, a crest cabinet, rank history and team insights. Show numeric counts below earned crests and a labelled locked state.
- **Share cards.** Give the gameweek title priority. Keep the double compact, place reward values in parentheses and show a special by icon and name. Player and result exports follow the match sheet layout. Test the actual PNG at group-chat size.

## Do's and Don'ts

Keep day and night themes legible. Use local club marks, plain football language and the shared toast service. Avoid embedding private details in exports. Never make a color or animation the sole signal of a selection, deadline or reward.

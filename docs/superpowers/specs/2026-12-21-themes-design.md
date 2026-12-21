# Matchday and Clean Sport

Players can switch the entire app between charcoal and mint (Matchday) and white, slate and emerald (Clean Sport). Use the same layouts in both modes so players can change lighting while editing a prediction without losing their place.

## Approaches

Players liked both palettes and chose a top-bar switch over a single fixed theme. The third, purple option felt generic. A plain sun in dark mode and moon in light mode keep the header uncluttered. Give the icon a transparent 44px target, keyboard focus indicator and action label.

## Behavior

Follow the device preference on first visit. Remember a manual choice in this browser across reloads and logout. When storage is unavailable, allow switching for the current page. Apply the theme before first paint, including on sign-in. Keep the active view and all form inputs intact.

Share semantic colors across navigation, predictions, fixture and league views, standings, admin forms, dialogs, loading and feedback. Preserve existing rules and routes. Keep notification delivery, shared toast behavior and backend logging for separate work.

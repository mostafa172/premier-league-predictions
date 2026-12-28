import type { Fixture } from '../models/Fixture';

// A final-score correction may invalidate a previously recorded interval.
// Preserve a compatible split when the request only changes the final result.
export function halftimePatch(fixture: Fixture, body: Record<string, unknown>) {
  const home = body.homeScore === undefined ? fixture.homeScore : body.homeScore;
  const away = body.awayScore === undefined ? fixture.awayScore : body.awayScore;
  const { halftimeHome, halftimeAway } = body;
  const valid = (half: unknown, end: unknown) =>
    typeof half === 'number' && Number.isInteger(half) && half >= 0 &&
    typeof end === 'number' && half <= end;
  if (halftimeHome === undefined && halftimeAway === undefined) {
    if (fixture.halftimeHome != null && (!valid(fixture.halftimeHome, home) ||
        !valid(fixture.halftimeAway, away))) {
      return { halftimeHome: null, halftimeAway: null };
    }
    return {};
  }
  if (halftimeHome === null && halftimeAway === null) return { halftimeHome, halftimeAway };
  if (!valid(halftimeHome, home) || !valid(halftimeAway, away)) return null;
  return { halftimeHome: Number(halftimeHome), halftimeAway: Number(halftimeAway) };
}

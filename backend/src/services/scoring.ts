import type { Fixture } from '../models/Fixture';

type Version = Fixture['scoringVersion'];

// Mirrors migration 008 for unsaved fixtures and proposed gameweek edits.
export function versionForGameweek(gameweek: number): Version {
  if (!Number.isInteger(gameweek) || gameweek < 1 || gameweek > 38) {
    throw new Error('A valid assigned gameweek is required for scoring');
  }
  return gameweek < 19 ? 'classic' : 'gw19';
}

export function matchPoints(
  version: Version,
  predictedHome: number,
  predictedAway: number,
  actualHome: number,
  actualAway: number,
  isDouble: boolean,
): number {
  const pick = predictedHome - predictedAway;
  const result = actualHome - actualAway;
  const correctOutcome = Math.sign(pick) === Math.sign(result);
  const margin = pick === result ? 2 : 0;
  const home = predictedHome === actualHome;
  const away = predictedAway === actualAway;
  const multiplier = isDouble ? 2 : 1;

  switch (version) {
    case 'classic': {
      const outcome = correctOutcome ? (result === 0 ? 2 : 1) : 0;
      return (outcome + margin + (home && away ? 4 : 0)) * multiplier;
    }
    case 'gw19': {
      const teamGoals = Number(home) + Number(away);
      return (Number(correctOutcome) + margin + teamGoals + (home && away ? 2 : 0)) * multiplier;
    }
    default:
      throw new Error('Unknown fixture scoring version');
  }
}

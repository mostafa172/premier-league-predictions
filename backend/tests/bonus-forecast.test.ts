import { describe, expect, it } from 'vitest';
import { buildForecast, type PreviousSeason } from '../src/services/bonuses/forecast';

// The 2025/26 league totals and just the clubs needed for the playground examples.
const previous: PreviousSeason = {
  matches: 380, homeGoals: 580, awayGoals: 465,
  teams: [
    { teamId: 1, played: 38, scored: 71, conceded: 27 },
    { teamId: 2, played: 38, scored: 27, conceded: 68 },
    { teamId: 3, played: 38, scored: 46, conceded: 65 },
    { teamId: 4, played: 38, scored: 38, conceded: 75 },
  ],
};

describe('bonus goal forecasts', () => {
  it('matches the GW1 playground forecast for a returning team against a promoted team', () => {
    const predict = buildForecast([], previous, [1, 5, 6]);
    const [home, away] = predict(1, 5);
    expect(home).toBeCloseTo(2.30373705, 7);
    expect(away).toBeCloseTo(0.66805551, 7);
    expect(predict(1, 6)).toEqual([home, away]);
  });

  it('matches the GW19 playground with unequal numbers of completed fixtures', () => {
    // Recreate the two clubs' aggregate goal records from the trial.
    const current = [
      ...Array.from({ length: 16 }, (_, i) => ({
        homeTeamId: 1, awayTeamId: 6, homeScore: i < 12 ? 2 : 1, awayScore: i < 14 ? 1 : 0,
      })),
      ...Array.from({ length: 17 }, (_, i) => ({
        homeTeamId: 6, awayTeamId: 5, homeScore: i === 0 ? 3 : 2, awayScore: i === 0 ? 2 : 1,
      })),
    ];
    const [home, away] = buildForecast(current, previous, [1, 5, 6])(1, 5);
    expect(home).toBeCloseTo(2.65384736, 7);
    expect(away).toBeCloseTo(0.62811358, 7);
    expect(buildForecast([...current].reverse(), previous, [1, 5, 6])(1, 5)).toEqual([home, away]);
  });

  it('starts with neutral team strengths and dampens a single outlier without history', () => {
    expect(buildForecast([], null, [1, 2])(1, 2)).toEqual([1.5, 1.2]);
    const result = { homeTeamId: 1, awayTeamId: 2, homeScore: 5, awayScore: 0 };
    const predict = buildForecast([result], null, [1, 2, 3]);
    expect(predict(1, 3)[0]).toBeGreaterThan(1.5);
    expect(predict(1, 3)[0]).toBeLessThan(2);
    expect(predict(2, 3)[0]).toBeLessThan(1.5);
    expect(predict(3, 2)[0]).toEqual(predict(1, 3)[0]);
  });

  it('uses league averages for new clubs if no teams left the competition', () => {
    const predict = buildForecast([], previous, [1, 2, 3, 4, 5, 6]);
    expect(predict(5, 6)).toEqual([580 / 380, 465 / 380]);
  });
});

import type { PreviousSeason } from './forecast';

// Aggregate of the 380 completed football-data PL matches from 2025–26
// used by the season simulator. Columns are provider ID, played, for, against.
const totals = [
  [57, 38, 71, 27],
  [58, 38, 56, 49],
  [61, 38, 58, 52],
  [62, 38, 47, 50],
  [63, 38, 47, 51],
  [64, 38, 63, 53],
  [65, 38, 77, 35],
  [66, 38, 69, 50],
  [67, 38, 53, 55],
  [71, 38, 42, 48],
  [73, 38, 48, 57],
  [76, 38, 27, 68],
  [328, 38, 38, 75],
  [341, 38, 49, 56],
  [351, 38, 48, 51],
  [354, 38, 41, 51],
  [397, 38, 52, 46],
  [402, 38, 55, 52],
  [563, 38, 46, 65],
  [1044, 38, 58, 54],
];

export function previousLeagueSeason(localIds: Map<number, number>): PreviousSeason {
  return {
    matches: 380, homeGoals: 580, awayGoals: 465, firstHalfGoals: 452,
    teams: totals.map(([id, played, scored, conceded]) => ({
      // Retain relegated clubs even if absent from this season.
      teamId: localIds.get(id) ?? -id, played, scored, conceded,
    })),
  };
}

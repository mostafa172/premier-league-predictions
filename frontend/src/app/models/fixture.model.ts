/* filepath: frontend/src/app/models/fixture.model.ts */
import { Team } from './team.model';

export type BonusPick = 1 | 2 | 3;
export type BonusChoice = { points: BonusPick; probability: number } & (
  | { kind: 'half_at_least' | 'half_at_most'; half: 'first' | 'second'; threshold: number; side?: never }
  | { kind: 'half_goalless' | 'more_goals_in_half'; half: 'first' | 'second'; threshold?: never; side?: never }
  | { kind: 'both_halves_score' | 'halftime_draw'; threshold?: never; side?: never }
  | { kind: 'team_scores_both_halves' | 'halftime_lead'; side: 'home' | 'away'; threshold?: never }
  | { kind: 'total_at_least' | 'total_at_most' | 'total_exact'; threshold: number; side?: never }
  | { kind: 'team_at_least' | 'team_at_most' | 'win_by_at_least'; side: 'home' | 'away'; threshold: number }
  | { kind: 'clean_sheet'; side: 'home' | 'away'; threshold?: never }
  | { kind: 'both_score' | 'one_or_both_fail'; side?: never; threshold?: never }
);

export function awaitingHalftime(fixture: Fixture, ...picks: (BonusPick | null | undefined)[]): boolean {
  if (fixture.halftimeHome != null && fixture.halftimeAway != null) return false;
  return fixture.bonusMenu?.choices.some(choice => picks.includes(choice.points) &&
    ('half' in choice || choice.kind === 'both_halves_score' ||
      choice.kind === 'team_scores_both_halves' || choice.kind === 'halftime_draw' ||
      choice.kind === 'halftime_lead')) ?? false;
}

export interface Fixture {
  bonusMenu?: { choices: BonusChoice[]; model: string; publishedAt: string } | null;
  bonusDeferred?: boolean;
  halftimeHome?: number | null;
  halftimeAway?: number | null;
  halftimePending?: boolean;
  id: number;
  homeTeamId: number;
  awayTeamId: number;
  homeTeam: Team;
  awayTeam: Team;
  matchDate: Date;
  deadline: Date;
  homeScore?: number;
  awayScore?: number;
  status: 'upcoming' | 'live' | 'finished';
  gameweek: number;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface CreateFixtureRequest {
  homeTeamId: number;
  awayTeamId: number;
  matchDate: string;
  gameweek: number;
}

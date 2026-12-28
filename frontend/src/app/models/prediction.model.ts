import type { BonusPick } from './fixture.model';

export interface Prediction {
  id: number;
  userId: number;
  fixtureId: number;
  homeScore: number;
  awayScore: number;
  points?: number;
  isDouble?: boolean;
  bonusPick?: BonusPick | null;
  secondBonusPick?: BonusPick | null;
  bonusPoints?: number;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface PredictionRequest {
  fixtureId: number;
  homeScore: number;
  awayScore: number;
  isDouble?: boolean;
  bonusPick?: BonusPick | null;
  bonusPublishedAt?: string;
}

interface LeaderboardEntry {
  rank: number;
  userId: number;
  username: string;
  totalPoints: number;
  totalPredictions: number;
}

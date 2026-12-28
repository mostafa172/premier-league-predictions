export const trophyNames = {
  sharpshooter: 'Sharpshooter',
  oracle: 'Oracle',
  perfect_ten: 'Perfect Ten',
  bonus_expert: 'Bonus Expert',
} as const;

export interface WeeklyAward {
  trophy: keyof typeof trophyNames;
  points: number;
}

export interface TrophyProgress {
  exactScores: number;
  correctOutcomes: number;
  bonusHits: number;
  baseBonusPoints: number;
  settled: boolean;
  bonusPending: boolean;
}

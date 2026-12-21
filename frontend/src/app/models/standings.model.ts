export interface Standing {
  userId: number;
  username: string;
  totalPoints: number;
  rank: number;
  movement?: number | null;
  isCreator?: boolean;
}

export interface GameweekBoard {
  gameweek: number;
  rows: Standing[];
}

export interface StandingsResponse {
  success: boolean;
  data: Standing[];
  gameweeks: GameweekBoard[];
}

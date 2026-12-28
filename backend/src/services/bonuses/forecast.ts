export interface PlayedMatch {
  homeTeamId: number;
  awayTeamId: number;
  homeScore: number;
  awayScore: number;
  halftimeHome?: number | null;
  halftimeAway?: number | null;
}

interface Totals {
  played: number;
  scored: number;
  conceded: number;
}

export interface PreviousSeason {
  matches: number;
  homeGoals: number;
  awayGoals: number;
  firstHalfGoals?: number;
  teams: readonly (Totals & { teamId: number })[];
}

export type HalfShares = [number, number];

// Capture a competition's scoring split once, before pricing its next round.
// A result without a valid split still contributes to buildForecast.
export function buildHalfForecast(current: readonly PlayedMatch[], previous: PreviousSeason | null) {
  let total = previous?.firstHalfGoals == null ? 0 : previous.homeGoals + previous.awayGoals;
  let first = previous?.firstHalfGoals ?? 0;
  const known = current.flatMap(({ homeTeamId, awayTeamId, homeScore, awayScore, halftimeHome, halftimeAway }) => {
    if (halftimeHome == null || halftimeAway == null ||
        !Number.isInteger(halftimeHome) || !Number.isInteger(halftimeAway) ||
        halftimeHome < 0 || halftimeHome > homeScore || halftimeAway < 0 || halftimeAway > awayScore) return [];
    total += homeScore + awayScore;
    first += halftimeHome + halftimeAway;
    return [
      { scorer: homeTeamId, opponent: awayTeamId, goals: homeScore, firstHalf: halftimeHome },
      { scorer: awayTeamId, opponent: homeTeamId, goals: awayScore, firstHalf: halftimeAway },
    ];
  });

  function share(scorer: number, opponent: number) {
    // Shrink sparse samples toward 40 goals of league-wide timing evidence.
    let goals = 40;
    let firstHalf = 40 * (first / total);
    for (const result of known) {
      // Count head-to-head goals once, even when both filters match.
      if (scorer === result.scorer || opponent === result.opponent) {
        goals += result.goals;
        firstHalf += result.firstHalf;
      }
    }
    return firstHalf / goals;
  }

  return (home: number, away: number): HalfShares | undefined =>
    first > 0 && first < total ? [share(home, away), share(away, home)] : undefined;
}

const empty = (): Totals => ({ played: 0, scored: 0, conceded: 0 });

// The season simulator weights last season as eight matches and the league
// mean as four. Every completed current-season fixture then counts once.
const PRIOR_GAMES = 8;
const LEAGUE_GAMES = 4;

/** Build once per competition, using only results available before publication.
 * teamIds is the full current roster, including teams yet to play. */
export function buildForecast(
  current: readonly PlayedMatch[],
  previous: PreviousSeason | null,
  teamIds: readonly number[],
): (homeTeamId: number, awayTeamId: number) => [number, number] {
  const homeBase = previous?.matches && previous.homeGoals > 0
    ? previous.homeGoals / previous.matches : 1.5;
  const awayBase = previous?.matches && previous.awayGoals > 0
    ? previous.awayGoals / previous.matches : 1.2;
  const mean = (homeBase + awayBase) / 2;

  const roster = new Set(teamIds);
  const returning = new Map<number, Totals>();
  const relegated = empty();
  for (const team of previous?.teams ?? []) {
    if (roster.has(team.teamId)) {
      returning.set(team.teamId, team);
    } else {
      relegated.played += team.played;
      relegated.scored += team.scored;
      relegated.conceded += team.conceded;
    }
  }

  const results = new Map<number, Totals>();
  function record(id: number, scored: number, conceded: number) {
    const totals = results.get(id) ?? empty();
    totals.played++;
    totals.scored += scored;
    totals.conceded += conceded;
    results.set(id, totals);
  }
  for (const m of current) {
    record(m.homeTeamId, m.homeScore, m.awayScore);
    record(m.awayTeamId, m.awayScore, m.homeScore);
  }

  function strength(id: number) {
    // Promoted clubs inherit the pooled rates of the teams they replaced.
    // Without comparable history, use the league mean for both rates.
    const prior = returning.get(id) ?? relegated;
    const now = results.get(id) ?? empty();
    function factor(key: 'scored' | 'conceded') {
      const priorRate = prior.played ? prior[key] / prior.played : mean;
      const goals = now[key] + PRIOR_GAMES * priorRate + LEAGUE_GAMES * mean;
      const games = now.played + PRIOR_GAMES + LEAGUE_GAMES;
      return Number((goals / games / mean).toFixed(5));
    }
    return { attack: factor('scored'), defence: factor('conceded') };
  }

  return (homeTeamId, awayTeamId) => {
    const home = strength(homeTeamId);
    const away = strength(awayTeamId);
    return [homeBase * home.attack * away.defence, awayBase * away.attack * home.defence];
  };
}

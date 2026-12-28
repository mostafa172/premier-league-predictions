import { createHash } from 'node:crypto';
import type { HalfShares } from './forecast';

type Side = 'home' | 'away';
type Half = 'first' | 'second';
type HalfCondition =
  | { kind: 'half_at_least' | 'half_at_most'; half: Half; threshold: number; side?: never }
  | { kind: 'half_goalless' | 'more_goals_in_half'; half: Half; threshold?: never; side?: never }
  | { kind: 'both_halves_score' | 'halftime_draw'; threshold?: never; side?: never }
  | { kind: 'team_scores_both_halves' | 'halftime_lead'; side: Side; threshold?: never };
type Condition =
  | HalfCondition
  | { kind: 'total_at_least' | 'total_at_most' | 'total_exact'; threshold: number; side?: never }
  | { kind: 'team_at_least' | 'team_at_most' | 'win_by_at_least'; side: Side; threshold: number }
  | { kind: 'clean_sheet'; side: Side; threshold?: never }
  | { kind: 'both_score' | 'one_or_both_fail'; side?: never; threshold?: never };

export type BonusChoice = Condition & { points: 1 | 2 | 3; probability: number };

export function isHalfBonus(choice: Condition): choice is HalfCondition {
  switch (choice.kind) {
    case 'half_at_least':
    case 'half_at_most':
    case 'half_goalless':
    case 'more_goals_in_half':
    case 'both_halves_score':
    case 'team_scores_both_halves':
    case 'halftime_draw':
    case 'halftime_lead':
      return true;
    default: return false;
  }
}

// Use the same predicates for forecasting and for settling a final score.
export function matchesBonus(
  choice: Condition, home: number, away: number,
  halftimeHome?: number | null, halftimeAway?: number | null,
): boolean {
  if (isHalfBonus(choice)) {
    if (halftimeHome == null || halftimeAway == null ||
        !Number.isInteger(halftimeHome) || !Number.isInteger(halftimeAway) ||
        halftimeHome < 0 || halftimeHome > home || halftimeAway < 0 || halftimeAway > away) return false;
    const first = halftimeHome + halftimeAway;
    const second = home + away - first;
    const goals = 'half' in choice && choice.half === 'first' ? first : second;
    switch (choice.kind) {
      case 'half_at_least': return goals >= choice.threshold;
      case 'half_at_most': return goals <= choice.threshold;
      case 'half_goalless': return goals === 0;
      case 'more_goals_in_half': return 2 * goals > home + away;
      case 'both_halves_score': return first > 0 && second > 0;
      case 'team_scores_both_halves': return choice.side === 'home'
        ? halftimeHome > 0 && home > halftimeHome : halftimeAway > 0 && away > halftimeAway;
      case 'halftime_draw': return halftimeHome === halftimeAway;
      case 'halftime_lead': return choice.side === 'home' ? halftimeHome > halftimeAway : halftimeAway > halftimeHome;
    }
  }
  const team = choice.side === 'home' ? home : away;
  const opponent = choice.side === 'home' ? away : home;
  switch (choice.kind) {
    case 'total_at_least': return home + away >= choice.threshold;
    case 'total_at_most': return home + away <= choice.threshold;
    case 'total_exact': return home + away === choice.threshold;
    case 'team_at_least': return team >= choice.threshold;
    case 'team_at_most': return team <= choice.threshold;
    case 'clean_sheet': return opponent === 0;
    case 'both_score': return home > 0 && away > 0;
    case 'one_or_both_fail': return home === 0 || away === 0;
    case 'win_by_at_least': return team - opponent >= choice.threshold;
  }
}

function library(): Condition[] {
  const list: Condition[] = [];
  for (const threshold of [2, 3, 4, 5]) list.push({ kind: 'total_at_least', threshold });
  for (const threshold of [1, 2, 3, 4]) list.push({ kind: 'total_at_most', threshold });
  for (const threshold of [1, 2, 3, 4, 5]) list.push({ kind: 'total_exact', threshold });
  for (const side of ['home', 'away'] as const) {
    for (const threshold of [1, 2, 3, 4]) list.push({ kind: 'team_at_least', side, threshold });
    for (const threshold of [1, 2]) list.push({ kind: 'team_at_most', side, threshold });
    list.push({ kind: 'clean_sheet', side });
    for (const threshold of [2, 3, 4]) list.push({ kind: 'win_by_at_least', side, threshold });
  }
  list.push({ kind: 'both_score' }, { kind: 'one_or_both_fail' });
  return list;
}

function halfLibrary(): HalfCondition[] {
  const list: HalfCondition[] = [];
  for (const half of ['first', 'second'] as const) {
    for (const threshold of [1, 2, 3]) list.push({ kind: 'half_at_least', half, threshold });
    for (const threshold of [1, 2]) list.push({ kind: 'half_at_most', half, threshold });
    list.push({ kind: 'half_goalless', half }, { kind: 'more_goals_in_half', half });
  }
  list.push({ kind: 'both_halves_score' },
    { kind: 'team_scores_both_halves', side: 'home' }, { kind: 'team_scores_both_halves', side: 'away' },
    { kind: 'halftime_draw' }, { kind: 'halftime_lead', side: 'home' }, { kind: 'halftime_lead', side: 'away' });
  return list;
}

function family(choice: Condition): string {
  // Treat all half-based options as a single family, even in fallback tiers.
  if (isHalfBonus(choice)) return 'halves';
  const { kind } = choice;
  if (kind.startsWith('total_')) return 'total';
  if (kind.startsWith('team_')) return 'team';
  if (kind === 'one_or_both_fail') return 'both_score';
  return kind;
}

// Stable repetition and jitter keys from the V3 calibration. Independent of
// the UI wording, team names and user making the request.
function tags(c: Condition): [string, string] {
  const side = c.side === 'home' ? '@H' : '@A';
  const goals = c.threshold === 1 ? ' goal' : ' goals';
  switch (c.kind) {
    case 'half_at_least': return [c.half + 'min', c.threshold + '+ ' + c.half + '-half' + goals];
    case 'half_at_most': return [c.half + 'max', 'At most ' + c.threshold + ' ' + c.half + '-half' + goals];
    case 'half_goalless': return [c.half + 'zero', 'Goalless ' + c.half + ' half'];
    case 'more_goals_in_half': return ['more', 'More goals in the ' + c.half + ' half'];
    case 'both_halves_score': return ['bothhalves', 'Goals in both halves'];
    case 'team_scores_both_halves': return ['scoreboth', side + ' score in both halves'];
    case 'halftime_draw': return ['interval', 'Draw at half-time'];
    case 'halftime_lead': return ['interval', side + ' lead at half-time'];
    default: return [c.kind, [c.kind, c.side, c.threshold].join('/')];
  }
}

export function recordBonuses(choices: readonly BonusChoice[], seen: Map<string, number>): void {
  for (const c of choices) {
    for (const tag of tags(c)) seen.set(tag, (seen.get(tag) ?? 0) + 1);
  }
}

const fullTime = library();
const withHalves = [...fullTime, ...halfLibrary()];

function poisson(rate: number, limit: number): number[] {
  const mass = [Math.exp(-rate)];
  for (let i = 1; i <= limit; i++) mass.push(mass[i - 1] * rate / i);
  return mass;
}

// A scoreline has the same winning conditions for every fixture. Group
// identical sets once so only their probability masses vary across matches.
function outcomeGrid(halves: boolean) {
  const conditions = halves ? withHalves : fullTime;
  const groups = new Map<string, number>();
  const hits: number[][] = [];
  const cells: number[] = [];
  const limit = halves ? 9 : 18;
  for (let h = 0; h <= limit; h++) for (let a = 0; a <= limit; a++) {
    for (let x = 0; x <= (halves ? limit : 0); x++) for (let y = 0; y <= (halves ? limit : 0); y++) {
      const wins: number[] = [];
      conditions.forEach((condition, i) => {
        if (matchesBonus(condition, h + x, a + y, h, a)) wins.push(i);
      });
      const key = wins.join(',');
      let group = groups.get(key);
      if (group === undefined) {
        group = hits.length;
        groups.set(key, group);
        hits.push(wins);
      }
      cells.push(group);
    }
  }
  return { hits, cells, limit };
}

let fullGrid: ReturnType<typeof outcomeGrid> | undefined;
let halfGrid: ReturnType<typeof outcomeGrid> | undefined;

function distribution(home: number, away: number, shares?: HalfShares) {
  const { hits, cells, limit } = shares
    ? (halfGrid ??= outcomeGrid(true)) : (fullGrid ??= outcomeGrid(false));
  const h = shares ? home * shares[0] : home;
  const a = shares ? away * shares[1] : away;
  const rates = shares ? [h, a, home - h, away - a] : [h, a];
  const masses = new Float64Array(hits.length);
  const [firstHome, firstAway, secondHome = [1], secondAway = [1]] = rates.map(rate => poisson(rate, limit));
  let total = 0;
  let cell = 0;
  for (const u of firstHome) for (const v of firstAway) {
    for (const x of secondHome) for (const y of secondAway) {
      const p = u * v * x * y;
      masses[cells[cell++]] += p;
      total += p;
    }
  }
  if (!Number.isFinite(total) || total < (shares ? .99995 : .99999)) return undefined;
  const count = shares ? withHalves.length : fullTime.length;
  const probabilities = Array<number>(count).fill(0);
  const joint = Array.from({ length: count }, () => new Float64Array(count));
  hits.forEach((wins, index) => {
    const p = masses[index] / total;
    for (const i of wins) {
      probabilities[i] += p;
      for (const j of wins) joint[i][j] += p;
    }
  });
  return { probabilities, joint };
}

function tier(p: number, tight: boolean): number {
  if (tight) {
    if (p >= .60 && p <= .80) return 0;
    if (p >= .32 && p <= .50) return 1;
    if (p >= .18 && p <= .30) return 2;
    return -1;
  }
  if (p < .12 || p > .80) return -1;
  return p >= .55 ? 0 : p >= .32 ? 1 : 2;
}

function select(home: number, away: number, penalties: number[], shares?: HalfShares): BonusChoice[] | undefined {
  const grid = distribution(home, away, shares);
  if (!grid) return undefined;
  const { probabilities, joint } = grid;
  const candidates = shares ? withHalves : fullTime;
  const families = candidates.map(family);
  function pair(i: number, j: number): number {
    const both = joint[i][j], p = probabilities[i], q = probabilities[j];
    // Require outcomes in which both win, and in which either wins alone.
    if (families[i] === families[j] || Math.min(both, p - both, q - both) < 1e-9) return Infinity;
    return .14 * Math.abs(both - p * q) / Math.sqrt(p * (1 - p) * q * (1 - q));
  }

  for (const tight of [true, false]) {
    const bins: number[][] = [[], [], []];
    const costs = probabilities.map((p, i) => {
      const index = tier(p, tight);
      if (index < 0) return Infinity;
      bins[index].push(i);
      return Math.abs(p - [.67, .43, .22][index]) + penalties[i];
    });

    let best = Infinity;
    let winner: number[] | undefined;
    for (const easy of bins[0]) {
      for (const medium of bins[1]) {
        const base = costs[easy] + costs[medium] + pair(easy, medium);
        if (base >= best) continue;
        for (const hard of bins[2]) {
          const cost = base + costs[hard] + pair(easy, hard) + pair(medium, hard);
          if (cost < best) {
            winner = [easy, medium, hard];
            best = cost;
          }
        }
      }
    }
    if (winner) {
      return winner.map((i, index) => ({
        ...candidates[i],
        points: ([1, 2, 3] as const)[index],
        probability: probabilities[i],
      }));
    }
  }
}

export function chooseBonuses(
  homeGoals: number, awayGoals: number, seed: string, seen: Map<string, number>, shares?: HalfShares,
): BonusChoice[] {
  if (![homeGoals, awayGoals].every(rate => Number.isFinite(rate) && rate >= 0)) {
    throw new Error('Expected finite, nonnegative scoring rates');
  }
  if (shares?.some(share => !Number.isFinite(share) || share <= 0 || share >= 1)) {
    throw new Error('Expected first-half shares between zero and one');
  }
  const penalties = (shares ? withHalves : fullTime).map(condition => {
    const [kind, tag] = tags(condition);
    const jitter = createHash('sha256').update(seed + '/' + tag).digest().readUInt32BE() / 2 ** 32;
    return .075 * (seen.get(kind) ?? 0) + .17 * (seen.get(tag) ?? 0) + .055 * jitter;
  });

  // Only shrink an extreme forecast if neither set of tiers offers a legal trio.
  // The final attempt uses neutral rates regardless of the size of the input.
  for (const weight of [1, .5, .25, .125, 0]) {
    const home = weight * homeGoals + (1 - weight) * 1.5;
    const away = weight * awayGoals + (1 - weight) * 1.2;
    const choices = select(home, away, penalties, shares);
    if (choices) {
      recordBonuses(choices, seen);
      return choices;
    }
  }
  throw new Error('Bonus library cannot form a trio at neutral scoring rates');
}

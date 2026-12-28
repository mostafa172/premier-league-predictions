import type { BonusChoice } from '../../models/fixture.model';
import type { WeeklyAward } from '../../models/trophies';
import { Special, specialNames } from '../special-inventory/special-inventory.component';

export interface Club { id: number; name: string; logoUrl?: string }
export interface Saved {
  id: number; gameweek: number; homeTeam: Club; awayTeam: Club;
  home: number; away: number; backupHome: number | null; backupAway: number | null;
  finalHome: number | null; finalAway: number | null;
  special: Special | null; doubled: boolean; choices: BonusChoice[];
  points: number; bonusHits: number; baseBonusPoints: number; bonusPoints: number; upcoming: boolean;
  result: null | {exact: boolean; outcome: boolean; margin: boolean; specialGain: number; pending: number};
}
export interface Week {
  gameweek: number; weeklyPoints: number; overallPoints: number; achievementPoints: number;
  weeklyRank: number | null; overallRank: number | null; awards: WeeklyAward[];
  capturedAt: string | null; originalWeeklyRank: number | null; originalOverallRank: number | null;
  originalWeeklyPoints: number | null; originalOverallPoints: number | null;
}
export interface Profile {
  picks: Saved[]; history: Week[]; rank: number | null; movement: number | null;
}

export const trophies = [
  {id:'sharpshooter', color:'#ff9099', name:'Sharpshooter', icon:'sniper', rule:'4 exact scores', points:3},
  {id:'oracle', color:'#71edcc', name:'Oracle', icon:'precision', rule:'8 correct outcomes', points:2},
  {id:'perfect_ten', color:'#c5b6ff', name:'Perfect Ten', icon:'triple', rule:'10 correct outcomes', points:5},
  {id:'bonus_expert', color:'#ffd277', name:'Bonus Expert', icon:'bonus_boost', rule:'7 bonus hits and 9 base bonus points before Boost', points:2}
] as const;
export type Trophy = typeof trophies[number];
export const periods = ['Season','GW1–18','GW19–38'];
export function stats(data: Profile, period = 0) {
  const include = (row: {gameweek:number}) => !period || (period === 1 ? row.gameweek < 19 : row.gameweek >= 19);
  const played = data.picks.filter(p => include(p) && p.result);
  const weeks = data.history.filter(include).map(w => {
    const picks = played.filter(p => p.gameweek === w.gameweek);
    return {...w, picks, exact: picks.filter(p => p.result?.exact).length};
  });
  const closed = weeks.filter(w => w.picks.length);
  const record = (key: 'exact'|'weeklyPoints', lowest = false) => {
    if (!closed.length) return '—';
    const value = (lowest ? Math.min : Math.max)(...closed.map(w => w[key]));
    const tied = closed.filter(w => w[key] === value).map(w => w.gameweek);
    return value + (key === 'exact' ? '' : ' pts') + ' · GW' + tied.join(', ');
  };
  const totals = (list: Saved[]) => ({
    points: list.reduce((n,p) => n+p.points,0), count: list.length,
    exact: list.filter(p => p.result?.exact).length,
    outcome: list.filter(p => p.result?.outcome).length,
    margin: list.filter(p => p.result?.margin).length,
  });
  const clubs = new Map<number,Club>();
  for (const p of played) for (const club of [p.homeTeam,p.awayTeam]) clubs.set(club.id,club);
  const teams = [...clubs.values()].map(team => ({...team,...totals(played.filter(p =>
    p.homeTeam.id === team.id || p.awayTeam.id === team.id))}));
  const specials = (Object.keys(specialNames) as Special[]).flatMap(id => {
    const picks = played.filter(p => p.special === id);
    return picks.length ? [{name:specialNames[id], week:picks[0].gameweek,
      gain:picks.reduce((n,p)=>n+p.result!.specialGain,0)}] : [];
  });
  const prizes = weeks.reduce((n,w)=>n+w.achievementPoints,0);
  const summary = totals(played);
  const points = summary.points + prizes;
  const rounds = new Set(played.map(p=>p.gameweek)).size;
  const latest = played.at(-1)?.gameweek;
  const recent = played.filter(p => p.gameweek === latest);
  const latestStats = {...totals(recent), week: latest,
    hits:recent.reduce((n,p)=>n+p.bonusHits,0),base:recent.reduce((n,p)=>n+p.baseBonusPoints,0)};
  const pending = played.reduce((n,p)=>n+p.result!.pending,0);
  return {...summary,latestStats,points,rounds,prizes,teams,specials,weeks,pending,
    average:rounds ? (points/rounds).toFixed(1) : '—',
    best:record('weeklyPoints'),worst:record('weeklyPoints',true),most:record('exact'),
    match:[...played].sort((a,b)=>b.points-a.points)[0],
    hits:played.reduce((n,p)=>n+p.bonusHits,0),
    bonuses:played.reduce((n,p)=>n+p.choices.length,0)-pending,
    base:played.reduce((n,p)=>n+p.baseBonusPoints,0),
    cabinet:trophies.map(t=>({...t, wins:weeks.filter(w=>w.awards.some(a=>a.trophy===t.id)).reverse()})),
    unlocked: trophies.filter(t=>weeks.some(w=>w.awards.some(a=>a.trophy===t.id))).length,
    earned: weeks.reduce((n,w)=>n+w.awards.length,0),
    awards:weeks.filter(w=>w.awards.length).reverse()
  };
}
export type Summary = ReturnType<typeof stats>;

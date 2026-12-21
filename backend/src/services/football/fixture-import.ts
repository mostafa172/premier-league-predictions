import { Team } from '../../models/Team';
import { sequelize } from '../../config/sequelize';
import { Transaction, UniqueConstraintError } from 'sequelize';
import { FOOTBALL_CONFIG } from '../../config/football';
import { FootballProvider } from '../../integrations/football';
import { Fixture, FixtureStatus } from '../../models/Fixture';
import { displayTeamName, TeamResolver } from './team-mapping.service';

const day = 86400000;

export function parseWindow(input: Record<string, unknown>) {
  const { competition, from, until } = input;
  const gameweek = input.gameweek == null ? undefined : Number(input.gameweek);
  if (typeof competition !== 'string' || !/^[A-Z0-9]{2,12}$/.test(competition) ||
      ((competition !== 'PL') !== (gameweek !== undefined)) ||
      (gameweek !== undefined && (!Number.isInteger(gameweek) || gameweek < 1 || gameweek > 38)) ||
      typeof from !== 'string' || typeof until !== 'string') return null;
  const start = Date.parse(from);
  const end = Date.parse(until);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start ||
      end - start > 31 * day + 3600000 ||
      new Date(start).toISOString() !== from || new Date(end).toISOString() !== until) return null;
  return { competition, start, end, gameweek };
}

type Window = NonNullable<ReturnType<typeof parseWindow>>;

export async function searchFixtures(provider: FootballProvider, range: Window) {
  const matches = await provider.listMatches({
    competition: range.competition,
    season: range.competition === FOOTBALL_CONFIG.competition ? FOOTBALL_CONFIG.season || undefined : undefined,
    dateFrom: new Date(range.start),
    dateTo: new Date(Math.ceil(range.end / day) * day)
  });
  // The provider accepts UTC dates. Trim the result to the user's local calendar days.
  const candidates = matches.filter(m => m.competitionCode === range.competition &&
    m.kickoff.getTime() >= range.start && m.kickoff.getTime() < range.end)
    .sort((a, b) => +a.kickoff - +b.kickoff);
  if (!candidates.length) return [];
  const [resolver, fixtures] = await Promise.all([
    TeamResolver.load(),
    Fixture.findAll({ attributes: ['id', 'matchDate', 'syncSource', 'externalId', 'homeTeamId', 'awayTeamId', 'gameweek', 'competitionCode'] })
  ]);

  return candidates.map(m => {
    const foreign = range.competition !== 'PL';
    const home = resolver.find(m.homeTeam, foreign);
    const away = resolver.find(m.awayTeam, foreign);
    const gameweek = range.gameweek ?? m.matchday ?? 0;
    const existing = fixtures.find(f => f.externalId === m.externalId && f.syncSource === provider.name)
      ?? fixtures.find(f => f.homeTeamId === home?.id && f.awayTeamId === away?.id &&
        ((f.externalId == null && (!foreign || +f.matchDate === +m.kickoff)) ||
          (f.gameweek === gameweek && (f.competitionCode ?? 'PL') === range.competition)));
    const available = m.status === 'upcoming' && +m.kickoff > Date.now() &&
      Number.isInteger(gameweek) && gameweek >= 1 && gameweek <= 38;
    const validTeams = m.homeTeam.externalId > 0 && m.awayTeam.externalId > 0 &&
      m.homeTeam.externalId !== m.awayTeam.externalId && m.homeTeam.name && m.awayTeam.name;
    const state = existing ? 'existing' : !available ? 'unavailable' :
      !validTeams || (!foreign && (!home || !away)) || (home && home.id === away?.id) ? 'unmapped' : 'available';
    return {
      key: [range.competition, m.externalId, +m.kickoff, gameweek, m.homeTeam.externalId, m.awayTeam.externalId].join('-'),
      competition: range.competition, externalId: m.externalId, kickoff: m.kickoff, gameweek: existing?.gameweek ?? gameweek, state,
      fixtureId: existing?.id,
      home: { provider: m.homeTeam, id: home?.id, name: home?.name ?? m.homeTeam.name, logo: home?.logoUrl || m.homeTeam.crest },
      away: { provider: m.awayTeam, id: away?.id, name: away?.name ?? m.awayTeam.name, logo: away?.logoUrl || m.awayTeam.crest }
    };
  });
}

type Candidates = Awaited<ReturnType<typeof searchFixtures>>;
interface Result {
  key: string;
  outcome: 'created' | 'existing' | 'changed' | 'failed';
  fixtureId?: number;
  externalId?: number;
  gameweek?: number;
}

// For new clubs, use provider identity. Three-letter abbreviations can collide across leagues.
async function teamId(club: Candidates[number]['home'], source: string, transaction: Transaction) {
  if (club.id) return club.id;
  const remote = club.provider;
  const linked = await Team.findOne({ where: { externalSource: source, externalId: remote.externalId }, transaction });
  if (linked) return linked.id;
  let abbreviation = (remote.tla || remote.name).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
  if (!abbreviation || await Team.findOne({ where: { abbreviation }, transaction })) {
    abbreviation = ('X' + remote.externalId.toString(36)).toUpperCase().slice(-5);
  }
  const created = await Team.create({
    name: displayTeamName(remote.name), abbreviation, logoUrl: remote.crest,
    externalId: remote.externalId, externalSource: source
  }, { transaction });
  return created.id;
}

// Only newly fetched provider rows supply fixture values. Never update an existing fixture.
export async function importSelection(source: string, rows: Candidates, keys: string[]) {
  const results: Result[] = [];
  for (const key of new Set(keys)) {
    const row = rows.find(item => item.key === key);
    const result: Result = { key, outcome: 'changed', externalId: row?.externalId, gameweek: row?.gameweek };
    results.push(result);
    if (row?.fixtureId) {
      result.outcome = 'existing';
      result.fixtureId = row.fixtureId;
      continue;
    }
    if (!row || row.state !== 'available' || +row.kickoff <= Date.now()) continue;
    try {
      const values = {
        matchDate: row.kickoff, gameweek: row.gameweek, deadline: row.kickoff,
        status: FixtureStatus.UPCOMING, externalId: row.externalId, syncSource: source,
        lastSyncedAt: new Date(), competitionCode: row.competition
      };
      const fixture = row.home.id && row.away.id
        ? await Fixture.create({ ...values, homeTeamId: row.home.id, awayTeamId: row.away.id })
        : await sequelize.transaction(async transaction => {
            const homeTeamId = await teamId(row.home, source, transaction);
            const awayTeamId = await teamId(row.away, source, transaction);
            return Fixture.create({ ...values, homeTeamId, awayTeamId }, { transaction });
          });
      result.fixtureId = fixture.id;
      result.outcome = 'created';
    } catch (error) {
      // A concurrent scheduled sync or another admin can win the unique insert.
      result.outcome = 'failed';
      if (error instanceof UniqueConstraintError) {
        const existing = await Fixture.findOne({ where: { syncSource: source, externalId: row.externalId } });
        if (existing) {
          result.outcome = 'existing';
          result.fixtureId = existing.id;
        }
      }
    }
  }
  return results;
}

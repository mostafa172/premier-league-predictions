import { describe, it, expect, vi, afterEach } from 'vitest';
import { Fixture } from '../src/models/Fixture';
import { Team } from '../src/models/Team';
import { importSelection, searchFixtures, parseWindow } from '../src/services/football/fixture-import';
import type { FootballProvider, ProviderMatch } from '../src/integrations/football';

const window = { competition: 'PL', from: '2090-01-01T00:00:00.000Z', until: '2090-01-03T00:00:00.000Z' };
const match = {
  externalId: 17, competitionCode: 'PL', kickoff: new Date('2090-01-02T18:00:00Z'),
  status: 'upcoming', matchday: 8, homeTeam: { externalId: 1, name: 'Arsenal' },
  awayTeam: { externalId: 2, name: 'Chelsea' }
} as ProviderMatch;

function setup(existing: object[] = [], matches = [match]) {
  vi.spyOn(Team, 'findAll').mockResolvedValue([match.homeTeam, match.awayTeam].map(t =>
    ({ ...t, id: t.externalId, abbreviation: t.name.slice(0, 3) } as Team)));
  vi.spyOn(Fixture, 'findAll').mockResolvedValue(existing as Fixture[]);
  const create = vi.spyOn(Fixture, 'create').mockResolvedValue({ id: 6 } as Fixture);
  const provider = { name: 'test', listMatches: vi.fn().mockResolvedValue(matches) } as unknown as FootballProvider;
  return { provider, create };
}

describe('selective fixture import', () => {
  afterEach(() => { vi.restoreAllMocks(); });
  it('bounds dates and requires a destination for other competitions', () => {
    expect(parseWindow(window)).toBeTruthy();
    expect(parseWindow({ ...window, competition: 'CL' })).toBeNull();
    expect(parseWindow({ ...window, until: window.from })).toBeNull();
    expect(parseWindow({ ...window, until: '2091-01-01T00:00:00.000Z' })).toBeNull();
  });
  it('imports a cup tie without a matchday into the chosen week', async () => {
    const { provider, create } = setup([], [{ ...match, competitionCode: 'CL', matchday: null }]);
    const range = parseWindow({ ...window, competition: 'CL', gameweek: '19' })!;
    const rows = await searchFixtures(provider, range);
    expect(rows[0]).toMatchObject({ gameweek: 19, state: 'available' });
    await importSelection(provider.name, rows, [rows[0].key]);
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ competitionCode: 'CL', gameweek: 19 }));
    expect(parseWindow({ ...window, competition: 'CL', gameweek: '39' })).toBeNull();
    expect(parseWindow({ ...window, competition: '../', gameweek: '2' })).toBeNull();
  });
  it('previews without writes and identifies a manual fixture', async () => {
    const { provider, create } = setup([{ id: 3, homeTeamId: 1, awayTeamId: 2, gameweek: 8 }]);
    const rows = await searchFixtures(provider, parseWindow(window)!);
    expect(rows[0]).toMatchObject({ fixtureId: 3, state: 'existing' });
    expect(create).not.toHaveBeenCalled();
  });
  it('uses provider values, sets the deadline and skips stale selections', async () => {
    const { provider, create } = setup();
    const rows = await searchFixtures(provider, parseWindow(window)!);
    const result = await importSelection(provider.name, rows, [rows[0].key, 'stale']);
    expect(result.map(r => r.outcome)).toEqual(['created', 'changed']);
    expect(create).toHaveBeenCalledOnce();
    expect(create).toHaveBeenCalledWith(expect.objectContaining({
      deadline: match.kickoff, matchDate: match.kickoff, gameweek: 8, externalId: 17
    }));
  });
  it('never creates duplicate, finished, postponed or unmapped fixtures', async () => {
    const { provider, create } = setup([{ id: 12, externalId: 17, syncSource: 'test' }], [
      match, { ...match, externalId: 18, status: 'finished' },
      { ...match, externalId: 19, status: 'postponed' },
      { ...match, externalId: 20, awayTeam: { externalId: 99, name: 'Unknown' } }
    ]);
    const rows = await searchFixtures(provider, parseWindow(window)!);
    expect(rows.map(r => r.state)).toEqual(['existing', 'unavailable', 'unavailable', 'unmapped']);
    await importSelection(provider.name, rows, rows.map(r => r.key));
    expect(create).not.toHaveBeenCalled();
  });
});

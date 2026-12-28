import type { Response } from 'express';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AdminController } from '../src/controllers/admin.controller';
import { FixturesController } from '../src/controllers/fixtures.controller';
import type { AuthenticatedRequest } from '../src/middleware/auth.middleware';
import type { ProviderMatch } from '../src/integrations/football/provider.types';
import { Fixture, FixtureStatus } from '../src/models/Fixture';
import { HeadToHead } from '../src/models/HeadToHead';
import { Prediction } from '../src/models/Prediction';
import { SyncJob } from '../src/models/SyncRun';
import { applyMatchResult, applyVerifiedMatchResult } from '../src/services/football/result-sync.service';
import { createReport } from '../src/services/football/sync-report';
import { markSettled } from '../src/services/bonuses/settlement';

vi.mock('../src/services/bonuses/settlement', () => ({ markSettled: vi.fn() }));

afterEach(() => vi.restoreAllMocks());

// Use the real scoring method across each result entry point. Only storage is stubbed.
function classicMatch() {
  const kickoff = new Date('2026-12-30T20:15:00Z');
  const fixture = Fixture.build({
    id: 42, gameweek: 18, homeTeamId: 1, awayTeamId: 2,
    matchDate: kickoff, deadline: kickoff, status: FixtureStatus.LIVE,
    externalId: 101, syncSource: 'football-data',
  });
  vi.spyOn(Fixture, 'findByPk').mockResolvedValue(fixture);
  vi.spyOn(fixture, 'update').mockImplementation(async patch => Object.assign(fixture, patch));
  vi.spyOn(HeadToHead, 'destroy').mockResolvedValue(0);

  const predictions = [true, false].map((isDouble, i) => {
    const prediction = Prediction.build({
      fixtureId: fixture.id, userId: i + 1, predictedHomeScore: i,
      predictedAwayScore: i, isDouble, points: 0,
    });
    prediction.fixture = fixture;
    vi.spyOn(prediction, 'update').mockImplementation(async patch => Object.assign(prediction, patch));
    return prediction;
  });
  vi.spyOn(Prediction, 'findAll').mockResolvedValue(predictions);
  return { fixture, points: () => predictions.map(p => p.points) };
}

describe('halftime corrections', () => {
  it.each(['admin result', 'fixture edit'])('validates and recalculates a split-only edit through %s', async path => {
    const { fixture } = classicMatch();
    Object.assign(fixture, { gameweek: 19, status: FixtureStatus.FINISHED, homeScore: 2, awayScore: 1 });
    const req = {
      user: { id: 1, isAdmin: true }, params: { fixtureId: '42', id: '42' },
      body: { halftimeHome: 3, halftimeAway: 0 }
    } as unknown as AuthenticatedRequest;
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn() } as unknown as Response;
    const edit = () => path === 'admin result' ? new AdminController().updateFixtureResult(req, res)
      : new FixturesController().updateFixture(req, res);
    await edit();
    expect(res.status).toHaveBeenLastCalledWith(400);
    expect(fixture.update).not.toHaveBeenCalled();
    req.body.halftimeHome = 0;
    await edit();
    expect(res.status).toHaveBeenLastCalledWith(200);
    expect(markSettled).toHaveBeenLastCalledWith(42, 2, 1, 0, 0);
  });
});

describe('GW18 results use classic draw rewards', () => {
  it.each(['admin result', 'fixture edit'])('scores a 0–0 through %s', async path => {
    const { fixture, points } = classicMatch();
    const id = String(fixture.id);
    const req = {
      user: { id: 1, username: 'admin', email: 'admin@example.test', isAdmin: true },
      params: { id, fixtureId: id },
      body: { homeScore: 0, awayScore: 0 },
    } as unknown as AuthenticatedRequest;
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn() } as unknown as Response;
    if (path === 'admin result') await new AdminController().updateFixtureResult(req, res);
    else await new FixturesController().updateFixture(req, res);

    expect(res.status).toHaveBeenCalledWith(200);
    expect(Prediction.findAll).toHaveBeenCalledWith(expect.objectContaining({ where: { fixtureId: id } }));
    expect(points()).toEqual([16, 4]);
  });

  it('replaces the original points when the provider corrects a final score', async () => {
    const { fixture, points } = classicMatch();
    const match: ProviderMatch = {
      externalId: 101, competitionCode: 'PL', matchday: 18, kickoff: fixture.matchDate,
      status: 'finished', rawStatus: 'FINISHED', homeScore: 0, awayScore: 0,
      homeTeam: { externalId: 1, name: 'Team A', tla: 'AAA' },
      awayTeam: { externalId: 2, name: 'Team B', tla: 'BBB' },
    };
    const report = createReport(SyncJob.RESULTS, 'football-data', 'PL', false);
    await applyMatchResult(fixture, match, report, { dryRun: false });
    expect(points()).toEqual([16, 4]);

    const verification = createReport(SyncJob.VERIFY_RESULTS, 'football-data', 'PL', false);
    await applyVerifiedMatchResult(fixture, { ...match, homeScore: 1, awayScore: 1 },
      verification, { dryRun: false });
    expect(points()).toEqual([8, 8]);
  });
});

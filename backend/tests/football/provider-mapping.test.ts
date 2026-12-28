import { describe, expect, it } from 'vitest';
import {
  mapRawMatch,
  retryAfterMs,
} from '../../src/integrations/football/football-data.provider';

const rawMatch = (overrides: Record<string, unknown> = {}) => ({
  id: 560591,
  utcDate: '2026-09-18T19:00:00Z',
  status: 'TIMED',
  matchday: 5,
  competition: { code: 'PL' },
  homeTeam: { id: 402, name: 'Brentford FC', shortName: 'Brentford', tla: 'BRE' },
  awayTeam: { id: 61, name: 'Chelsea FC', shortName: 'Chelsea', tla: 'CHE' },
  score: {
    fullTime: { home: null, away: null },
    halfTime: { home: null, away: null },
  },
  ...overrides,
});

describe('football-data match mapping', () => {
  it('maps a scheduled match onto our fixture shape', () => {
    const match = mapRawMatch(rawMatch() as never, 'PL');

    expect(match).toMatchObject({
      externalId: 560591,
      competitionCode: 'PL',
      matchday: 5,
      status: 'upcoming',
      rawStatus: 'TIMED',
      homeScore: null,
      awayScore: null,
    });
    expect(match.kickoff.toISOString()).toBe('2026-09-18T19:00:00.000Z');
    expect(match.homeTeam).toMatchObject({ externalId: 402, tla: 'BRE' });
    expect(match.awayTeam).toMatchObject({ externalId: 61, tla: 'CHE' });
  });

  it.each([
    ['SCHEDULED', 'upcoming'],
    ['TIMED', 'upcoming'],
    ['IN_PLAY', 'live'],
    ['PAUSED', 'live'],
    ['FINISHED', 'finished'],
    ['AWARDED', 'finished'],
    ['POSTPONED', 'postponed'],
    ['SUSPENDED', 'postponed'],
    ['CANCELLED', 'cancelled'],
  ])('translates %s to %s', (rawStatus, expected) => {
    const match = mapRawMatch(rawMatch({ status: rawStatus }) as never, 'PL');
    expect(match.status).toBe(expected);
  });

  it('falls back to upcoming for a status we have never seen', () => {
    const match = mapRawMatch(rawMatch({ status: 'WEATHER_DELAY' }) as never, 'PL');
    expect(match.status).toBe('upcoming');
    expect(match.rawStatus).toBe('WEATHER_DELAY');
  });

  it('reads the running score while a match is in play', () => {
    const match = mapRawMatch(
      rawMatch({
        status: 'IN_PLAY',
        score: {
          fullTime: { home: 1, away: 2 },
          halfTime: { home: 0, away: 1 },
        },
      }) as never,
      'PL'
    );

    expect(match).toMatchObject({ status: 'live', homeScore: 1, awayScore: 2 });
  });

  it('uses the half time score when full time has not been published yet', () => {
    const match = mapRawMatch(
      rawMatch({
        status: 'PAUSED',
        score: {
          fullTime: { home: null, away: null },
          halfTime: { home: 2, away: 0 },
        },
      }) as never,
      'PL'
    );

    expect(match).toMatchObject({ status: 'live', homeScore: 2, awayScore: 0 });
  });

  it('keeps a nil-nil final result rather than treating it as missing', () => {
    const match = mapRawMatch(
      rawMatch({
        status: 'FINISHED',
        score: {
          fullTime: { home: 0, away: 0 },
          halfTime: { home: 0, away: 0 },
        },
      }) as never,
      'PL'
    );

    expect(match).toMatchObject({
      status: 'finished', homeScore: 0, awayScore: 0, halftimeHome: 0, halftimeAway: 0
    });
  });

  it('retains the halftime split independently of regulation full time', () => {
    const line = mapRawMatch(rawMatch({
      status: 'FINISHED',
      score: { duration: 'REGULAR', fullTime: { home: 2, away: 3 }, halfTime: { home: 1, away: 0 } },
    }), 'PL');
    expect(line).toMatchObject({ homeScore: 2, awayScore: 3, halftimeHome: 1, halftimeAway: 0 });
  });

  it.each([
    ['FINISHED', 'REGULAR', undefined],
    ['FINISHED', 'REGULAR', { home: 0, away: null }],
    ['FINISHED', 'REGULAR', { home: -1, away: 0 }],
    ['FINISHED', 'REGULAR', { home: 0.5, away: 0 }],
    ['FINISHED', 'REGULAR', { home: 3, away: 0 }],
    ['FINISHED', 'EXTRA_TIME', { home: 0, away: 0 }],
    ['FINISHED', 'PENALTY_SHOOTOUT', { home: 0, away: 0 }],
    ['AWARDED', 'REGULAR', { home: 0, away: 0 }],
    ['PAUSED', 'REGULAR', { home: 0, away: 0 }],
  ])('withholds unusable split for %s %s %j', (status, duration, halfTime) => {
    const line = mapRawMatch(rawMatch({
      status,
      score: { duration, fullTime: { home: 2, away: 1 }, halfTime },
    }), 'PL');
    expect(line).toMatchObject({ homeScore: 2, awayScore: 1, halftimeHome: null, halftimeAway: null });
  });

  it('reports a null matchday so cup ties can be filtered out', () => {
    const match = mapRawMatch(rawMatch({ matchday: null }) as never, 'PL');
    expect(match.matchday).toBeNull();
  });

  it('falls back to the requested competition when the payload omits it', () => {
    const match = mapRawMatch(rawMatch({ competition: {} }) as never, 'CL');
    expect(match.competitionCode).toBe('CL');
  });
});

describe('honouring the rate limit reset', () => {
  it('reads the wait from the reset header', () => {
    const error = {
      response: { headers: { 'x-requestcounter-reset': '27' } },
    } as never;

    // One second of padding so we do not retry on the boundary.
    expect(retryAfterMs(error, 'irrelevant')).toBe(28000);
  });

  it('reads the wait out of the message when there is no header', () => {
    const error = { response: { headers: {} } } as never;

    expect(
      retryAfterMs(error, 'You reached your request limit. Wait 11 seconds.')
    ).toBe(12000);
  });

  it('returns nothing when the provider gives no hint', () => {
    const error = { response: { headers: {} } } as never;

    expect(retryAfterMs(error, 'Internal server error')).toBeUndefined();
  });
});

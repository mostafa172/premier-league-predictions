import { describe, expect, it, vi } from 'vitest';
import { pool } from '../src/config/database';
import { recordAudit, auditQuery, eventDetails } from '../src/services/audit';

describe('audit history', () => {
  it('only keeps bounded identifiers and known fields', () => {
    expect(eventDetails({
      fixtureId: '42', gameweek: 39, userId: '5/token', leagueId: ['4'],
      password: 'secret', token: 'secret', joinCode: 'secret', email: 'secret',
      isDouble: false, predictionId: 8, reason: 'raw database error'
    })).toEqual({ fixtureId: 42, predictionId: 8, isDouble: false });
  });

  it('uses bound filters and stable descending cursor pagination', () => {
    const query = auditQuery({ before: '50', actor: '4', action: 'prediction', outcome: 'failure' });
    expect(query?.values).toEqual(expect.arrayContaining(['50', 4, 'prediction', 'failure']));
    expect(query?.text).toContain('ORDER BY id DESC');
    expect(query?.text).not.toContain('prediction');
    expect(auditQuery({ actor: 'abc' })).toBeNull();
    expect(auditQuery({ before: '-1' })).toBeNull();
    expect(auditQuery({ requestId: 'bad' })).toBeNull();
    expect(auditQuery({ since: 'invalid' })).toBeNull();
  });

  it('keeps the original operation available when storage fails', async () => {
    const query = vi.spyOn(pool, 'query').mockRejectedValueOnce(new Error('private database error'));
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      await recordAudit({ source: 'api', action: 'auth.login', outcome: 'failure' });
      expect(log).toHaveBeenCalledOnce();
      expect(JSON.stringify(log.mock.calls)).not.toContain('private database error');
    } finally {
      query.mockRestore();
      log.mockRestore();
    }
  });
});

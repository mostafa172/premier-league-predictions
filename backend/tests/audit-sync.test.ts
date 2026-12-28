import { afterEach, describe, expect, it, vi } from 'vitest';
import { pool } from '../src/config/database';
import { SyncJob, SyncRun } from '../src/models/SyncRun';
import { recordAudit } from '../src/services/audit';
import { runSyncJob } from '../src/services/football';
import * as teams from '../src/services/football/team-mapping.service';
import * as results from '../src/services/football/result-sync.service';
import * as schedule from '../src/services/football/schedule-sync.service';
import { publishDueBonuses } from '../src/services/bonuses/publication';
import type { FootballProvider } from '../src/integrations/football';

vi.mock('../src/services/audit', () => ({ recordAudit: vi.fn() }));
vi.mock('../src/services/bonuses/publication', () => ({ publishDueBonuses: vi.fn() }));

const options = {
  actorId: 9, requestId: 'ccaa3ba8-a6dc-474b-80df-b8e24ac21db3',
  provider: { name: 'test', requestCount: 0 } as FootballProvider
};

function setup(locked: boolean) {
  const query = vi.fn().mockResolvedValue({ rows: [{ locked }] });
  vi.spyOn(pool, 'connect').mockResolvedValue({ query, release: vi.fn() } as never);
  vi.spyOn(SyncRun, 'create').mockResolvedValue({ id: 42, update: vi.fn() } as never);
}

describe('football sync audit trail', () => {
  afterEach(() => { vi.restoreAllMocks(); vi.clearAllMocks(); });

  it('links a completed run to the initiating admin request', async () => {
    setup(true);
    vi.spyOn(teams, 'syncTeams').mockResolvedValue(undefined);
    await runSyncJob(SyncJob.TEAMS, options);
    expect(publishDueBonuses).not.toHaveBeenCalled();
    expect(recordAudit).toHaveBeenCalledWith(expect.objectContaining({
      action: 'sync.teams', outcome: 'success', actorId: 9, requestId: options.requestId,
      details: expect.objectContaining({ syncRunId: 42 })
    }));
  });

  it('keeps the run ID on failure without persisting provider errors', async () => {
    setup(true);
    vi.spyOn(teams, 'syncTeams').mockRejectedValue(new Error('private provider message'));
    await expect(runSyncJob(SyncJob.TEAMS, options)).rejects.toThrow('private provider message');
    expect(recordAudit).toHaveBeenCalledWith(expect.objectContaining({
      outcome: 'failure', details: expect.objectContaining({ syncRunId: 42 })
    }));
    expect(JSON.stringify(vi.mocked(recordAudit).mock.calls)).not.toContain('private provider message');
  });

  it('identifies lock contention separately from failed jobs', async () => {
    setup(false);
    expect(await runSyncJob(SyncJob.TEAMS, options)).toBeNull();
    expect(recordAudit).toHaveBeenCalledWith(expect.objectContaining({ outcome: 'skipped' }));
  });
});

describe('bonus publication after a football sync', () => {
  afterEach(() => { vi.restoreAllMocks(); vi.clearAllMocks(); });

  it.each([SyncJob.RESULTS, SyncJob.RECONCILE, SyncJob.VERIFY_RESULTS, SyncJob.SCHEDULE])(
    'checks for due bonuses after %s, without extra provider requests', async job => {
      setup(true);
      vi.spyOn(results, 'syncResults').mockResolvedValue(undefined);
      vi.spyOn(results, 'syncReconcile').mockResolvedValue(undefined);
      vi.spyOn(results, 'findResultVerificationCandidates').mockResolvedValue([{} as never]);
      vi.spyOn(results, 'syncResultVerification').mockResolvedValue(undefined);
      vi.spyOn(schedule, 'syncSchedule').mockResolvedValue(undefined);
      vi.mocked(publishDueBonuses).mockResolvedValue(10);
      const report = await runSyncJob(job, options);
      expect(publishDueBonuses).toHaveBeenCalledTimes(1);
      expect(report?.apiRequests).toBe(0);
      expect(report?.changes).toContainEqual(expect.objectContaining({ action: 'publish' }));
    }
  );

  it('skips dry runs, failed jobs, incomplete scoring and idle verification polls', async () => {
    setup(true);
    const run = vi.spyOn(results, 'syncResults').mockResolvedValue(undefined);
    await runSyncJob(SyncJob.RESULTS, { ...options, dryRun: true });
    run.mockRejectedValueOnce(new Error('offline'));
    await expect(runSyncJob(SyncJob.RESULTS, options)).rejects.toThrow('offline');
    run.mockImplementationOnce(async (_, __, report) => { report.scoringIncomplete = true; });
    await runSyncJob(SyncJob.RESULTS, options);
    vi.spyOn(results, 'findResultVerificationCandidates').mockResolvedValue([]);
    await runSyncJob(SyncJob.VERIFY_RESULTS, options);
    expect(publishDueBonuses).not.toHaveBeenCalled();
  });
});

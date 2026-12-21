import { afterEach, describe, expect, it, vi } from 'vitest';
import { pool } from '../src/config/database';
import { SyncJob, SyncRun } from '../src/models/SyncRun';
import { recordAudit } from '../src/services/audit';
import { runSyncJob } from '../src/services/football';
import * as teams from '../src/services/football/team-mapping.service';
import type { FootballProvider } from '../src/integrations/football';

vi.mock('../src/services/audit', () => ({ recordAudit: vi.fn() }));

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

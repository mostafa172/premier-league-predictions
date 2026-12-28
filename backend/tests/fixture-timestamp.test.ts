import { types } from 'pg';
import { describe, expect, it } from 'vitest';
import { sequelize } from '../src/config/sequelize';

describe('PostgreSQL fixture times', () => {
  it('reads a UTC kickoff independent of the server clock and preserves explicit offsets', () => {
    const manager = (sequelize as any).connectionManager;
    const timestamp = manager.getTypeParser(types.builtins.TIMESTAMP, 'text');
    const zoned = manager.getTypeParser(types.builtins.TIMESTAMPTZ, 'text');
    expect(timestamp('2026-12-27 17:21:03.656').toISOString()).toBe('2026-12-27T17:21:03.656Z');
    expect(zoned('2026-12-27 17:21:03.656+02').toISOString()).toBe('2026-12-27T15:21:03.656Z');
  });
});

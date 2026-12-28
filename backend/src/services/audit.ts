import { randomUUID } from 'node:crypto';
import { pool } from '../config/database';

interface AuditEvent {
  source: 'api' | 'sync' | 'browser' | 'system';
  action: string;
  outcome: 'success' | 'failure' | 'aborted' | 'skipped';
  actorId?: number;
  requestId?: string;
  status?: number;
  durationMs?: number;
  details?: Record<string, unknown>;
}

function positiveId(value: unknown): number | undefined {
  if (typeof value !== 'string' && typeof value !== 'number') return;
  if (/^[1-9]\d{0,9}$/.test(String(value)) && Number(value) <= 2147483647) return Number(value);
}

const reasons = new Set(['deadline_passed', 'double_locked', 'duplicate_pick', 'fixture_closed',
  'invalid_credentials', 'invalid_score', 'invalid_bonus', 'special_locked', 'league_not_found', 'already_joined']);

export function eventDetails(input: Record<string, unknown>) {
  const result: Record<string, number | boolean | string> = {};
  for (const key of ['fixtureId', 'externalId', 'predictionId', 'leagueId', 'userId', 'teamId', 'syncRunId', 'gameweek']) {
    const id = positiveId(input[key]);
    if (id && (key !== 'gameweek' || id <= 38)) result[key] = id;
  }
  for (const key of ['created', 'updated', 'predictionsScored', 'warnings']) {
    const value = input[key];
    if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0) result[key] = value;
  }
  for (const key of ['isDouble', 'dryRun']) {
    const value = input[key];
    if (typeof value === 'boolean') result[key] = value;
  }
  if (typeof input.competition === 'string' && /^[A-Z0-9]{2,12}$/.test(input.competition)) {
    result.competition = input.competition;
  }
  if (typeof input.page === 'string' && ['predictions','fixtures','leaderboard','leagues','admin','auth'].includes(input.page)) {
    result.page = input.page;
  }
  if (typeof input.reason === 'string' && reasons.has(input.reason)) result.reason = input.reason;
  return result;
}

export async function recordAudit(event: AuditEvent): Promise<void> {
  const requestId = event.requestId ?? randomUUID();
  const details = eventDetails(event.details ?? {});
  try {
    await pool.query(
      `INSERT INTO audit_events
         (request_id, source, action, outcome, actor_id, status, duration_ms, details)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [requestId, event.source, event.action, event.outcome, event.actorId,
        event.status, event.durationMs, details]
    );
  } catch {
    console.error('Audit storage unavailable', JSON.stringify({ ...event, requestId, details }));
  }
}

export const pageSize = 50;

export function auditQuery(filters: Record<string, unknown>) {
  const clauses: string[] = [];
  const values: (number | string)[] = [];
  const bind = (value: number | string) => '$' + values.push(value);
  const { actor, before, action, outcome, requestId, since, until } = filters;
  if (actor !== undefined) {
    const id = positiveId(actor);
    if (!id) return null;
    clauses.push('actor_id = ' + bind(id));
  }
  if (before !== undefined) {
    if (typeof before !== 'string' || !/^[1-9]\d{0,18}$/.test(before) ||
      BigInt(before) > 9223372036854775807n) return null;
    clauses.push('id < ' + bind(before));
  }
  if (action !== undefined) {
    if (typeof action !== 'string' || !/^[a-z0-9._-]{1,64}$/i.test(action)) return null;
    clauses.push('strpos(action, lower(' + bind(action) + ')) > 0');
  }
  if (outcome !== undefined) {
    if (typeof outcome !== 'string' || !['success', 'failure', 'aborted', 'skipped'].includes(outcome)) return null;
    clauses.push('outcome = ' + bind(outcome));
  }
  if (requestId !== undefined) {
    if (typeof requestId !== 'string' || !/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(requestId)) return null;
    clauses.push('request_id = ' + bind(requestId));
  }
  for (const [value, comparison] of [[since, '>='], [until, '<']] as const) {
    if (value === undefined) continue;
    if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) return null;
    clauses.push('occurred_at ' + comparison + ' ' + bind(new Date(value).toISOString()));
  }
  const text = `SELECT id, occurred_at AS "occurredAt", request_id AS "requestId", source,
    action, outcome, actor_id AS "actorId", status, duration_ms AS "durationMs", details
    FROM audit_events ${clauses.length ? 'WHERE ' + clauses.join(' AND ') : ''}
    ORDER BY id DESC LIMIT ${pageSize + 1}`;
  return { text, values };
}

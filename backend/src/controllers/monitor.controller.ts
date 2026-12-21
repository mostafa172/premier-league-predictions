import { RequestHandler } from 'express';
import { pool } from '../config/database';
import { AuthenticatedRequest } from '../middleware/auth.middleware';

export const errorSummary: RequestHandler = async (req: AuthenticatedRequest, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const period = String(req.query.period ?? '24');
  if (!['1', '24', '168'].includes(period)) return res.sendStatus(400);
  try {
    const admin = await pool.query('SELECT 1 FROM users WHERE id = $1 AND is_admin', [req.user?.id]);
    if (!admin.rowCount) return res.sendStatus(403);
    const { rows } = await pool.query(`
      WITH incidents AS (
        SELECT source, action, status, details->>'page' AS page, actor_id, occurred_at, request_id, id
        FROM audit_events
        WHERE occurred_at >= now() - $1::int * interval '1 hour'
          AND outcome = 'failure'
          AND (status >= 500 OR source IN ('sync','system','browser')
               OR action = 'admin.import_fixture.failed')
      )
      SELECT source, action, status, page, count(*)::int AS count,
        count(DISTINCT actor_id)::int AS users, max(occurred_at) AS latest,
        (array_agg(request_id ORDER BY occurred_at DESC, id DESC))[1] AS "requestId"
      FROM incidents GROUP BY source, action, status, page ORDER BY latest DESC`, [Number(period)]);
    return res.json({ data: rows, checkedAt: new Date(), uptime: Math.floor(process.uptime()) });
  } catch {
    return res.status(503).json({ message: 'Monitoring unavailable' });
  }
};

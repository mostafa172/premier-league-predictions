import { RequestHandler } from 'express';
import { pool } from '../config/database';
import { AuthenticatedRequest } from '../middleware/auth.middleware';
import { auditQuery, pageSize } from '../services/audit';

export const listAuditEvents: RequestHandler = async (req: AuthenticatedRequest, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const admin = await pool.query('SELECT 1 FROM users WHERE id = $1 AND is_admin', [req.user?.id]);
    if (!admin.rowCount) return res.sendStatus(403);
    const query = auditQuery(req.query);
    if (!query) return res.status(400).json({ message: 'Invalid audit filters' });
    const { rows } = await pool.query(query);
    return res.json({
      success: true,
      data: rows.slice(0, pageSize),
      next: rows.length > pageSize ? rows[pageSize - 1].id : null
    });
  } catch {
    return res.status(503).json({ message: 'Audit history unavailable' });
  }
};

const browserActions = new Set([
  'error.runtime', 'error.type', 'error.range', 'error.network',
  'theme.dark', 'theme.light', 'auth.logout', 'predictions.history_opened',
  'predictions.rules_opened', 'leagues.code_copied', 'leagues.copy_failed'
]);

export const browserActivity: RequestHandler = (req, res) => {
  const { action, fixtureId, gameweek } = req.body ?? {};
  if (!browserActions.has(action)) return res.sendStatus(400);
  Object.assign(res.locals, {
    browser: true, action, clientFailure: action.startsWith('error.') || action === 'leagues.copy_failed',
    page: action.startsWith('error.') ? req.body.page : undefined,
    fixtureId: action === 'predictions.history_opened' ? fixtureId : undefined,
    gameweek: action.startsWith('predictions.') ? gameweek : undefined
  });
  return res.status(204).end();
};

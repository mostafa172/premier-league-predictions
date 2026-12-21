import { RequestHandler } from 'express';
import { Fixture } from '../models/Fixture';
import { pool } from '../config/database';
import { FOOTBALL_CONFIG } from '../config/football';
import { createFootballProvider, FootballProviderError } from '../integrations/football';
import { AuthenticatedRequest } from '../middleware/auth.middleware';
import { recordAudit } from '../services/audit';
import { importSelection, parseWindow, searchFixtures } from '../services/football/fixture-import';

export const importOptions: RequestHandler = async (req: AuthenticatedRequest, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const admin = await pool.query('SELECT 1 FROM users WHERE id = $1 AND is_admin', [req.user?.id]);
    if (!admin.rowCount) return res.sendStatus(403);
    const weeks = await Fixture.findAll({ attributes: ['gameweek'], group: ['gameweek'], order: [['gameweek', 'ASC']] });
    const competitions = await createFootballProvider().listCompetitions?.();
    return res.json({ competitions, gameweeks: weeks.map(w => w.gameweek) });
  } catch {
    return res.status(502).json({ message: 'Couldn’t load competitions.' });
  }
};

export const fixtureImport: RequestHandler = async (req: AuthenticatedRequest, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const write = req.method === 'POST';
  const range = parseWindow(write ? req.body ?? {} : req.query);
  const keys = req.body?.keys;
  if (!range || (write && (!Array.isArray(keys) || !keys.length || keys.length > 100 ||
    keys.some(key => typeof key !== 'string' || !/^[A-Z0-9-]{1,80}$/.test(key))))) {
    return res.status(400).json({ message: 'Select a valid competition, gameweek, date range and up to 100 fixtures.' });
  }
  try {
    const admin = await pool.query('SELECT 1 FROM users WHERE id = $1 AND is_admin', [req.user?.id]);
    if (!admin.rowCount) return res.sendStatus(403);
    if (!FOOTBALL_CONFIG.apiKey) return res.status(503).json({ message: 'The football API key is missing.' });
    if (range.gameweek && !await Fixture.findOne({ where: { gameweek: range.gameweek } })) {
      return res.status(400).json({ message: 'Choose an existing gameweek.' });
    }
    const provider = createFootballProvider();
    const rows = await searchFixtures(provider, range);
    if (!write) return res.json({ data: rows });

    const results = await importSelection(provider.name, rows, keys);
    res.locals.created = results.filter(r => r.outcome === 'created').length;
    await Promise.all(results.map(result => recordAudit({
      requestId: res.locals.requestId, actorId: req.user?.id, source: 'api',
      action: 'admin.import_fixture.' + result.outcome,
      outcome: result.outcome === 'created' ? 'success' : result.outcome === 'failed' ? 'failure' : 'skipped',
      details: { competition: range.competition, externalId: result.externalId, gameweek: result.gameweek, fixtureId: result.fixtureId }
    })));
    return res.json({ data: results });
  } catch (err) {
    if (err instanceof FootballProviderError && err.status === 429) {
      return res.status(429).json({ message: 'Football API limit reached. Try again in a minute.' });
    }
    return res.status(502).json({ message: 'Couldn’t load fixtures. Please try again.' });
  }
};

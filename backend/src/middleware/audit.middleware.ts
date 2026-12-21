import { randomUUID } from 'node:crypto';
import { RequestHandler } from 'express';
import { AuthenticatedRequest } from './auth.middleware';
import { recordAudit } from '../services/audit';

export const auditRequest: RequestHandler = (req: AuthenticatedRequest, res, next) => {
  const started = Date.now();
  const requestId = randomUUID();
  res.locals.requestId = requestId;
  res.setHeader('X-Request-Id', requestId);
  const complete = () => {
    res.off('finish', complete);
    res.off('close', complete);
    const { action, actorId, browser, clientFailure } = res.locals;
    const aborted = !res.writableFinished;
    const failed = res.statusCode >= 400 || clientFailure;
    if (action === 'health' && !failed && !aborted) return;
    void recordAudit({
      requestId,
      source: browser ? 'browser' : 'api',
      action: action ?? 'request.unmatched',
      actorId: req.user?.id ?? actorId,
      outcome: aborted ? 'aborted' : failed ? 'failure' : 'success',
      status: aborted ? undefined : res.statusCode,
      durationMs: Date.now() - started,
      details: res.locals
    });
  };
  res.once('finish', complete);
  res.once('close', complete);
  next();
};

// Assign names before authentication so rejected attempts retain their target.
export const audit = (action: string): RequestHandler => (req, res, next) => {
  res.locals.action = action;
  for (const key of ['userId', 'fixtureId', 'leagueId', 'gameweek']) {
    if (req.params[key]) res.locals[key] = req.params[key];
  }
  if (req.params.id) {
    const resource = action.split('.')[0].slice(0, -1);
    res.locals[resource + 'Id'] = req.params.id;
  }
  next();
};

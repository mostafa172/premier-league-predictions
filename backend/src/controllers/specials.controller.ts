import type { Response } from 'express';
import type { AuthenticatedRequest } from '../middleware/auth.middleware';
import { AllocationError, StaleMenuError, inventory, saveWeek } from '../services/specials';

export async function getSpecials(req: AuthenticatedRequest, res: Response) {
  if (!req.user?.id) return res.status(401).json({ success: false });
  try {
    return res.json({ success: true, data: await inventory(req.user.id) });
  } catch {
    return res.status(500).json({ success: false, message: 'Could not load specials.' });
  }
}

export async function saveSpecials(req: AuthenticatedRequest, res: Response) {
  if (!req.user?.id) return res.status(401).json({ success: false });
  try {
    const rows = await saveWeek(req.user.id, Number(req.params.gameweek), req.body?.changes);
    return res.json({ success: true, data: rows });
  } catch (error) {
    if (error instanceof StaleMenuError) return res.status(409).json({
      success: false, code: 'stale_bonus_menu', message: error.message
    });
    if (error instanceof AllocationError) return res.status(400).json({ success: false, message: error.message });
    const code = (error as { parent?: {code?: string} }).parent?.code;
    if (code === '23505' || code === '23514') {
      return res.status(409).json({ success: false, message: 'Your picks changed. Refresh and try again.' });
    }
    return res.status(500).json({ success: false, message: 'Could not save your picks.' });
  }
}

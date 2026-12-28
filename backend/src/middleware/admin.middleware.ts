/* filepath: backend/src/middleware/admin.middleware.ts */
import { Response, NextFunction } from 'express';
import { pool } from '../config/database';
import { AuthenticatedRequest } from './auth.middleware';

export const requireAdmin = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  if (!req.user) {
    return res.status(401).json({
      success: false,
      message: 'Authentication required'
    });
  }

  const isAdmin = req.user.isAdmin || req.user.is_admin;
  
  if (!isAdmin) {
    return res.status(403).json({
      success: false,
      message: 'Access denied. Admin privileges required.'
    });
  }

  // A signed login can outlive the account or its admin role.
  try {
    const current = await pool.query('SELECT 1 FROM users WHERE id = $1 AND is_admin', [req.user.id]);
    if (!current.rowCount) {
      return res.status(403).json({ success: false, message: 'Access denied. Admin privileges required.' });
    }
  } catch {
    return res.status(503).json({ success: false, message: 'Unable to verify admin access.' });
  }

  next();
};

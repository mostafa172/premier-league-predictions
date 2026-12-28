import { errorSummary } from '../controllers/monitor.controller';
import { fixtureImport, importOptions } from '../controllers/fixture-import.controller';
import { listAuditEvents } from '../controllers/audit.controller';
import { audit } from '../middleware/audit.middleware';
/* filepath: backend/src/routes/admin.routes.ts */
import { Router } from 'express';
import { adminController } from '../controllers/admin.controller';
import { authenticateToken } from '../middleware/auth.middleware';
import { requireAdmin } from '../middleware/admin.middleware';

import { bonusMenus, changeBonusMenu } from '../controllers/bonus-menus.controller';

const router = Router();
router.get('/bonus-menus', audit('admin.bonus_menus'), authenticateToken, requireAdmin, bonusMenus);
router.post('/bonus-menus/:fixtureId/preview', audit('admin.bonus_preview'), authenticateToken, requireAdmin, changeBonusMenu(false));
router.post('/bonus-menus/:fixtureId/publish', audit('admin.bonus_publish'), authenticateToken, requireAdmin, changeBonusMenu(true));

router.get('/errors', audit('admin.errors'), authenticateToken, requireAdmin, errorSummary);

router.get('/fixture-import/options', audit('admin.import_options'), authenticateToken, requireAdmin, importOptions);
router.get('/fixture-import', audit('admin.search_fixtures'), authenticateToken, requireAdmin, fixtureImport);
router.post('/fixture-import', audit('admin.import_fixtures'), authenticateToken, requireAdmin, fixtureImport);

router.get('/audit-logs', audit('admin.audit_logs'), authenticateToken, requireAdmin, listAuditEvents);

// Admin routes - require authentication AND admin privileges
router.get('/fixtures', audit('admin.fixtures'), authenticateToken, requireAdmin, adminController.getAllFixtures.bind(adminController));
router.get('/users', audit('admin.users'), authenticateToken, requireAdmin, adminController.getUsers.bind(adminController));
router.get('/stats', audit('admin.stats'), authenticateToken, requireAdmin, adminController.getSystemStats.bind(adminController));

router.get('/sync/runs', audit('admin.sync_runs'), authenticateToken, requireAdmin, adminController.getSyncRuns.bind(adminController));
router.post('/sync/:job', audit('admin.trigger_sync'), authenticateToken, requireAdmin, adminController.triggerSync.bind(adminController));

router.post('/recalculate-points', audit('admin.recalculate_points'), authenticateToken, requireAdmin, adminController.recalculatePoints.bind(adminController));
router.put('/fixtures/statuses', audit('admin.update_statuses'), authenticateToken, requireAdmin, adminController.updateAllFixtureStatuses.bind(adminController));
router.put('/fixtures/:fixtureId/result', audit('admin.update_result'), authenticateToken, requireAdmin, adminController.updateFixtureResult.bind(adminController));

router.delete('/users/:userId', audit('admin.delete_user'), authenticateToken, requireAdmin, adminController.deleteUser.bind(adminController));
router.put('/users/:userId/promote', audit('admin.promote_user'), authenticateToken, requireAdmin, adminController.promoteUser.bind(adminController));

export default router;

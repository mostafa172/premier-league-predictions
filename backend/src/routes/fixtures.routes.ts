import { audit } from '../middleware/audit.middleware';
/* filepath: backend/src/routes/fixtures.routes.ts */
import { Router } from "express";
import { fixturesController } from "../controllers/fixtures.controller";
import { authenticateToken } from "../middleware/auth.middleware";
import { requireAdmin } from "../middleware/admin.middleware";

const router = Router();

// Public routes (with authentication)
router.get(
  "/", audit('fixtures.list'),
  authenticateToken,
  fixturesController.getAllFixtures.bind(fixturesController)
);
router.get(
  "/gameweek/:gameweek", audit('fixtures.gameweek'),
  authenticateToken,
  fixturesController.getFixturesByGameweek.bind(fixturesController)
);
router.get(
  "/upcoming", audit('fixtures.upcoming'),
  authenticateToken,
  fixturesController.getUpcomingFixtures.bind(fixturesController)
);
// Declared before "/:id" so the literal path is not swallowed by the parameter.
router.get(
  "/head-to-head/gameweek/:gameweek", audit('fixtures.history'),
  authenticateToken,
  fixturesController.getHeadToHeadByGameweek.bind(fixturesController)
);
router.get(
  "/:id", audit('fixtures.view'),
  authenticateToken,
  fixturesController.getFixtureById.bind(fixturesController)
);
router.get(
  "/gameweeks/closest", audit('fixtures.closest'),
  fixturesController.getClosestGameweek.bind(fixturesController)
);
router.get(
  "/gameweeks/closest-active", audit('fixtures.closest_active'),
  fixturesController.getClosestActiveGameweek.bind(fixturesController)
);

// Admin routes
router.post(
  "/", audit('fixtures.create'),
  authenticateToken,
  requireAdmin,
  fixturesController.createFixture.bind(fixturesController)
);
router.put(
  "/:id", audit('fixtures.update'),
  authenticateToken,
  requireAdmin,
  fixturesController.updateFixture.bind(fixturesController)
);
router.delete(
  "/:id", audit('fixtures.delete'),
  authenticateToken,
  requireAdmin,
  fixturesController.deleteFixture.bind(fixturesController)
);

export default router;

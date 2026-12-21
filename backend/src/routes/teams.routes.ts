import { audit } from '../middleware/audit.middleware';
/* filepath: backend/src/routes/teams.routes.ts */
import { Router } from 'express';
import { teamsController } from '../controllers/teams.controller';

const router = Router();

// Get all teams
router.get('/', audit('teams.list'), teamsController.getAllTeams.bind(teamsController));

// Get team by ID
router.get('/:id', audit('teams.view'), teamsController.getTeamById.bind(teamsController));

export default router;
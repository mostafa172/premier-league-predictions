import { audit } from '../middleware/audit.middleware';
import { Router } from 'express';
import { leaguesController } from '../controllers/leagues.controller';
import { authenticateToken } from '../middleware/auth.middleware';

const router = Router();

// League CRUD operations
router.post('/', audit('leagues.create'), authenticateToken, leaguesController.createLeague.bind(leaguesController));
router.get('/', audit('leagues.list'), authenticateToken, leaguesController.getAllLeagues.bind(leaguesController));
router.get('/my-leagues', audit('leagues.mine'), authenticateToken, leaguesController.getUserLeagues.bind(leaguesController));
router.get('/:leagueId', audit('leagues.view'), authenticateToken, leaguesController.getLeagueDetails.bind(leaguesController));

// League membership operations
router.post('/join', audit('leagues.join'), authenticateToken, leaguesController.joinLeague.bind(leaguesController));
router.delete('/:leagueId/leave', audit('leagues.leave'), authenticateToken, leaguesController.leaveLeague.bind(leaguesController));

// League management operations
router.delete('/:leagueId', audit('leagues.delete'), authenticateToken, leaguesController.deleteLeague.bind(leaguesController));

export default router;

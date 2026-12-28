import { getSpecials, saveSpecials } from '../controllers/specials.controller';
import { audit } from '../middleware/audit.middleware';
/* filepath: backend/src/routes/predictions.routes.ts */
import { Router } from 'express';
import { predictionsController } from '../controllers/predictions.controller';
import { authenticateToken } from '../middleware/auth.middleware';

const router = Router();
router.get('/specials', audit('predictions.specials'), authenticateToken, getSpecials);
router.put('/specials/:gameweek', audit('predictions.specials_save'), authenticateToken, saveSpecials);

// Public routes (with authentication)
router.get('/gameweek/:gameweek', audit('predictions.gameweek'), authenticateToken, predictionsController.getUserPredictionsByGameweek.bind(predictionsController));
router.get('/user/gameweek/:gameweek', audit('predictions.gameweek'), authenticateToken, predictionsController.getUserPredictionsByGameweek.bind(predictionsController));
router.get('/user/gameweek/:gameweek/total', audit('predictions.total'), authenticateToken, predictionsController.getUserGameweekTotal.bind(predictionsController));
router.get('/user/:userId/gameweek/:gameweek', audit('predictions.user_history'), authenticateToken, predictionsController.getOtherUserPredictions.bind(predictionsController));
router.get('/my-predictions', audit('predictions.mine'), authenticateToken, predictionsController.getUserPredictions.bind(predictionsController));
router.get('/profile', audit('predictions.profile'), authenticateToken, predictionsController.profile.bind(predictionsController));
router.get('/history', audit('predictions.history'), authenticateToken, predictionsController.getHistory.bind(predictionsController));
router.get('/leaderboard', audit('predictions.leaderboard'), authenticateToken, predictionsController.getLeaderboard.bind(predictionsController));

// Create/Update predictions
router.post('/', audit('predictions.create'), authenticateToken, predictionsController.createPrediction.bind(predictionsController));
router.post('/batch', audit('predictions.batch'), authenticateToken, predictionsController.createPrediction.bind(predictionsController)); // Use createPrediction for now
router.put('/:id', audit('predictions.update'), authenticateToken, predictionsController.updatePrediction.bind(predictionsController));
router.delete('/:id', audit('predictions.delete'), authenticateToken, predictionsController.deletePrediction.bind(predictionsController));

export default router;
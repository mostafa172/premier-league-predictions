import { getProfile } from '../services/profile';
import { awardPoints, playerHistory, weekAchievements } from '../services/achievements';
import { getStandings } from '../services/standings';
import { Response } from "express";
import { AuthenticatedRequest } from "../middleware/auth.middleware";
import { Prediction } from "../models/Prediction";
import { Fixture } from "../models/Fixture";
import { User } from "../models/User";
import { Op, QueryTypes, Transaction } from "sequelize";
import { sequelize } from "../config/sequelize";

type Operation = "create" | "update" | "delete";

class PredictionError extends Error {
  constructor(message: string, readonly reason?: string, readonly status = 400) {
    super(message);
  }
}

function deadlinePassed(fixture: Fixture) {
  const now = Date.now();
  return now >= new Date(fixture.deadline).getTime() || now >= new Date(fixture.matchDate).getTime();
}

function assertOpen(fixture: Fixture) {
  if (fixture.bonusDeferred || fixture.status !== "upcoming") {
    throw new PredictionError("This fixture is closed for predictions", "fixture_closed");
  }
  if (deadlinePassed(fixture)) {
    throw new PredictionError("Prediction deadline has passed", "deadline_passed");
  }
}

function validScore(score: unknown): score is number {
  return typeof score === "number" && Number.isInteger(score) && score >= 0 && score <= 20;
}

function validId(id: unknown): id is number {
  return typeof id === "number" && Number.isInteger(id) && id > 0 && id <= 2147483647;
}

async function moveDouble(userId: number, fixture: Fixture, transaction: Transaction) {
  const others = await Prediction.findAll({
    where: { userId, isDouble: true, fixtureId: { [Op.ne]: fixture.id } },
    include: [{
      model: Fixture, as: "fixture", required: true,
      where: { gameweek: fixture.gameweek },
      attributes: ["id", "deadline", "matchDate", "status", "bonusDeferred"],
    }],
    transaction,
    lock: transaction.LOCK.SHARE,
  });
  if (others.some(p => p.special === 'triple' || p.special === 'twin_double')) {
    throw new PredictionError("Manage the multiplier through Specials.", "double_locked");
  }
  // A confirmed postponement releases 2× even if the old kickoff has passed.
  if (others.some(p => !p.fixture.bonusDeferred &&
      (p.fixture.status !== "upcoming" || deadlinePassed(p.fixture)))) {
    throw new PredictionError("Double pick for this gameweek is locked", "double_locked");
  }
  if (others.length) {
    await Prediction.update({ isDouble: false }, {
      where: { userId, id: { [Op.in]: others.map(p => p.id) } }, transaction,
    });
  }
}

export class PredictionsController {
  createPrediction(req: AuthenticatedRequest, res: Response) {
    return this.writePrediction("create", req, res);
  }

  updatePrediction(req: AuthenticatedRequest, res: Response) {
    return this.writePrediction("update", req, res);
  }

  deletePrediction(req: AuthenticatedRequest, res: Response) {
    return this.writePrediction("delete", req, res);
  }

  private async writePrediction(operation: Operation, req: AuthenticatedRequest, res: Response) {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ success: false, message: "Unauthorized" });

    try {
      const { fixtureId, homeScore, awayScore, isDouble, bonusPick, bonusPublishedAt } = req.body ?? {};
      const creating = operation === "create";
      const id = creating ? undefined : Number(req.params.id);
      if (!validId(creating ? fixtureId : id)) {
        throw new PredictionError("Invalid fixture or prediction ID");
      }
      const hasScores = homeScore !== undefined || awayScore !== undefined;
      if (operation !== "delete") {
        if ((creating || hasScores) && (!validScore(homeScore) || !validScore(awayScore))) {
          throw new PredictionError("Scores must be whole numbers from 0 to 20", "invalid_score");
        }
        if (isDouble !== undefined && typeof isDouble !== "boolean") {
          throw new PredictionError("The double selection must be a boolean");
        }
        if (!hasScores && bonusPick === undefined && isDouble === undefined) {
          throw new PredictionError("No prediction changes supplied");
        }
      }

      const saved = await sequelize.transaction(async transaction => {
        // A player can submit several fixtures in parallel. Serialize their writes
        // so switching 2× and saving the new prediction always commit together.
        const player = await User.findByPk(userId, {
          attributes: ["id"], transaction, lock: transaction.LOCK.NO_KEY_UPDATE,
        });
        if (!player) throw new PredictionError("User not found", undefined, 404);

        const existing = await Prediction.findOne({
          where: creating ? { fixtureId, userId } : { id, userId },
          transaction,
        });
        if (creating && existing) {
          throw new PredictionError("Prediction already exists for this fixture", "duplicate_pick");
        }
        if (!creating && !existing) throw new PredictionError("Prediction not found", undefined, 404);

        const fixture = await Fixture.findByPk(existing?.fixtureId ?? fixtureId, {
          transaction, lock: transaction.LOCK.SHARE,
        });
        if (!fixture) throw new PredictionError("Fixture not found", undefined, 404);
        Object.assign(res.locals, { fixtureId: fixture.id, gameweek: fixture.gameweek });
        assertOpen(fixture);

        if (req.body?.secondBonusPick !== undefined || (existing?.secondBonusPick && bonusPick !== undefined)) {
          throw new PredictionError("Use the gameweek save to edit two bonuses.", "invalid_bonus");
        }
        if (existing?.special) {
          throw new PredictionError("Use the gameweek save to edit a special.", "special_locked");
        }
        if (operation === "delete") {
          await existing!.destroy({ transaction });
          return;
        }
        // Only the reward tier identifies a pick. Clients cannot supply its condition or award.
        const menu = fixture.bonusMenu;
        if (bonusPick != null && (
          ![1, 2, 3].includes(bonusPick) || fixture.gameweek < 19 ||
          !Array.isArray(menu?.choices) || !menu.choices.some(choice => choice.points === bonusPick) ||
          (!bonusPublishedAt || bonusPublishedAt !== menu.publishedAt)
        )) {
          throw new PredictionError("Choose an available bonus for this fixture", "invalid_bonus");
        }
        if (isDouble === true) {
          await moveDouble(userId, fixture, transaction);
          assertOpen(fixture);
        }
        if (existing) {
          return existing.update({
            ...(hasScores ? { predictedHomeScore: homeScore, predictedAwayScore: awayScore } : {}),
            ...(isDouble !== undefined ? { isDouble } : {}),
            ...(bonusPick !== undefined ? { bonusPick } : {}),
          }, { transaction });
        }
        return Prediction.create({
          userId, fixtureId: fixture.id, predictedHomeScore: homeScore, predictedAwayScore: awayScore,
          isDouble: isDouble ?? false, bonusPick: bonusPick ?? null,
        }, { transaction });
      });

      if (!saved) return res.json({ success: true, message: "Prediction deleted successfully" });
      Object.assign(res.locals, { predictionId: saved.id, isDouble: saved.isDouble });
      return res.json({
        success: true, data: saved,
        message: creating ? "Prediction created successfully" : "Prediction updated successfully",
      });
    } catch (error) {
      if (error instanceof PredictionError) {
        if (error.reason) res.locals.reason = error.reason;
        return res.status(error.status).json({ success: false, message: error.message });
      }
      const db = (error as { parent?: { code?: string; constraint?: string } }).parent;
      if (db?.code === "23514" && db.constraint === "weekly_bonus_limit") {
        return res.status(409).json({ success: false, message: "Choose at most 10 bonuses per gameweek." });
      }
      if (db?.code === "23514" && db.constraint === "bonus_pick_allowed") {
        res.locals.reason = "invalid_bonus";
        return res.status(400).json({ success: false, message: "This bonus is no longer available" });
      }
      console.error("Error saving prediction:", error);
      return res.status(500).json({ success: false, message: "Internal server error" });
    }
  }

  // Get user predictions
  async getUserPredictions(req: AuthenticatedRequest, res: Response) {
    try {
      const userId = req.user?.id;
      if (!userId)
        return res
          .status(401)
          .json({ success: false, message: "Unauthorized" });

      const predictions = await Prediction.findAll({
        where: { userId },
        include: [
          {
            model: Fixture,
            as: "fixture",
            include: [
              {
                model: sequelize.models.Team,
                as: "homeTeam",
                attributes: ["id", "name", "abbreviation", "logoUrl"],
              },
              {
                model: sequelize.models.Team,
                as: "awayTeam",
                attributes: ["id", "name", "abbreviation", "logoUrl"],
              },
            ],
          },
        ],
        order: [
          ["fixture", "gameweek", "ASC"],
          ["fixture", "matchDate", "ASC"],
        ],
      });

      res.json({ success: true, data: predictions });
    } catch (error) {
      console.error("Error getting user predictions:", error);
      res
        .status(500)
        .json({ success: false, message: "Internal server error" });
    }
  }

  // Get user predictions by gameweek
  async getUserPredictionsByGameweek(req: AuthenticatedRequest, res: Response) {
    try {
      const { gameweek } = req.params;
      const userId = req.user?.id;
      if (!userId)
        return res
          .status(401)
          .json({ success: false, message: "Unauthorized" });

      const predictions = await Prediction.findAll({
        where: { userId },
        include: [
          {
            model: Fixture,
            as: "fixture",
            where: { gameweek: parseInt(gameweek) },
            include: [
              {
                model: sequelize.models.Team,
                as: "homeTeam",
                attributes: ["id", "name", "abbreviation", "logoUrl"],
              },
              {
                model: sequelize.models.Team,
                as: "awayTeam",
                attributes: ["id", "name", "abbreviation", "logoUrl"],
              },
            ],
          },
        ],
        order: [["fixture", "matchDate", "ASC"]],
      });

      const summary = (await weekAchievements(Number(gameweek), [userId])).get(userId);
      res.json({ success: true, data: predictions, awards: summary?.awards ?? [], progress: summary?.progress ?? null });
    } catch (error) {
      console.error("Error getting user predictions by gameweek:", error);
      res
        .status(500)
        .json({ success: false, message: "Internal server error" });
    }
  }

  // Get user's total points for a specific gameweek
  async getUserGameweekTotal(req: AuthenticatedRequest, res: Response) {
    try {
      const { gameweek } = req.params;
      const userId = req.user?.id;
      if (!userId)
        return res
          .status(401)
          .json({ success: false, message: "Unauthorized" });

      const [result] = await sequelize.query<{totalPoints: number}>(
        'SELECT total_points AS "totalPoints" FROM weekly_scores WHERE user_id = :userId AND gameweek = :gameweek',
        { replacements: { userId, gameweek: Number(gameweek) }, type: QueryTypes.SELECT }
      );
      const totalPoints = Number(result?.totalPoints ?? 0);

      return res.status(200).json({
        success: true,
        data: {
          gameweek: parseInt(gameweek),
          totalPoints,
        },
      });
    } catch (error) {
      console.error("Error getting user gameweek total:", error);
      return res
        .status(500)
        .json({ success: false, message: "Internal server error" });
    }
  }

  // Get another user's predictions for a specific gameweek
  async getOtherUserPredictions(req: AuthenticatedRequest, res: Response) {
    try {
      const { userId, gameweek } = req.params;
      const currentUserId = req.user?.id;
      if (!currentUserId)
        return res
          .status(401)
          .json({ success: false, message: "Unauthorized" });

      // Get the target user's info
      const targetUser = await sequelize.models.User.findByPk(userId, {
        attributes: ["id", "username"],
      });

      if (!targetUser) {
        return res
          .status(404)
          .json({ success: false, message: "User not found" });
      }

      // Get fixtures for the gameweek
      const fixtures = await Fixture.findAll({
        where: { gameweek: parseInt(gameweek) },
        include: [
          {
            model: sequelize.models.Team,
            as: "homeTeam",
            attributes: ["id", "name", "abbreviation", "logoUrl"],
          },
          {
            model: sequelize.models.Team,
            as: "awayTeam",
            attributes: ["id", "name", "abbreviation", "logoUrl"],
          },
        ],
        order: [["matchDate", "ASC"]],
      });

      // Never expose an opponent's pick (including its existence or 2×) before kickoff.
      const now = Date.now();
      const revealedFixtureIds = fixtures
        .filter(f => !f.bonusDeferred && (f.status !== "upcoming" || new Date(f.matchDate).getTime() <= now))
        .map(f => f.id);
      const picks = await Prediction.findAll({
        attributes: ["fixtureId", "userId", "predictedHomeScore", "predictedAwayScore", "points", "isDouble", "bonusPick", "bonusPoints", "special", "backupHome", "backupAway", "secondBonusPick"],
        where: {
          [Op.or]: [
            { userId: currentUserId, fixtureId: fixtures.map(f => f.id) },
            { userId: Number(userId), fixtureId: revealedFixtureIds },
          ],
        },
      });
      const predictions = picks.filter(p => p.userId === Number(userId));
      const viewerPredictions = picks.filter(p => p.userId === currentUserId);
      const summaries = await weekAchievements(Number(gameweek), [currentUserId, Number(userId)]);
      const awards = summaries.get(Number(userId))?.awards ?? [];
      const viewerAwards = summaries.get(currentUserId)?.awards ?? [];
      const finished = new Set(fixtures.filter(f => !f.bonusDeferred && f.status === "finished").map(f => f.id));
      const points = (rows: Prediction[]) => rows.reduce(
        (sum, pick) => sum + (finished.has(pick.fixtureId) ? pick.points : 0), 0
      );

      return res.status(200).json({
        success: true,
        data: {
          user: {
            id: (targetUser as any).id,
            username: (targetUser as any).username,
          },
          gameweek: parseInt(gameweek),
          fixtures,
          predictions,
          revealedFixtureIds,
          viewerPredictions,
          awards,
          viewerAwards,
          viewerPoints: points(viewerPredictions) + awardPoints(viewerAwards),
          totalPoints: points(predictions) + awardPoints(awards),
        },
      });
    } catch (error) {
      console.error("Error getting other user predictions:", error);
      return res
        .status(500)
        .json({ success: false, message: "Internal server error" });
    }
  }

  async profile(req: AuthenticatedRequest, res: Response) {
    if (!req.user?.id) return res.status(401).json({success: false});
    try {
      res.set('Cache-Control', 'private, no-store');
      return res.json({success: true, data: await getProfile(req.user.id)});
    } catch {
      return res.status(500).json({success: false, message: 'Could not load your profile.'});
    }
  }

  async getHistory(req: AuthenticatedRequest, res: Response) {
    if (!req.user?.id) return res.status(401).json({success: false});
    try {
      return res.json({success: true, data: await playerHistory(req.user.id)});
    } catch {
      return res.status(500).json({success: false, message: 'Could not load your history.'});
    }
  }

  // Basic leaderboard
  async getLeaderboard(req: AuthenticatedRequest, res: Response) {
    try {
      const userId = req.user?.id;
      
      if (!userId) return res.status(401).json({ success: false, message: "Unauthorized" });
      const { overall, gameweeks } = await getStandings({ viewerId: userId });
      return res.status(200).json({ success: true, data: overall, gameweeks });
    } catch (error) {
      console.error("Error getting leaderboard:", error);
      return res
        .status(500)
        .json({ success: false, message: "Internal server error" });
    }
  }
}

export const predictionsController = new PredictionsController();

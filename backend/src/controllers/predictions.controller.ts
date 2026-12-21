import { Request, Response } from "express";
import { AuthenticatedRequest } from "../middleware/auth.middleware";
import { Prediction } from "../models/Prediction";
import { Fixture } from "../models/Fixture";
import { Team } from "../models/Team";
import { Op, QueryTypes } from "sequelize";
import { sequelize } from "../config/sequelize";

function isFixtureLocked(fixture: Fixture) {
  return (
    new Date() >= new Date(fixture.deadline) || fixture.status !== "upcoming"
  );
}

export class PredictionsController {
  // Create single prediction
  async createPrediction(req: AuthenticatedRequest, res: Response) {
    try {
      const { fixtureId, homeScore, awayScore, isDouble } = req.body;
      res.locals.fixtureId = fixtureId;
      const userId = req.user?.id;

      if (!userId)
        return res
          .status(401)
          .json({ success: false, message: "Unauthorized" });

      // basic validation (allow null only if you're not creating—here we are creating, so require numbers)
      if (
        homeScore == null ||
        awayScore == null ||
        homeScore < 0 ||
        awayScore < 0
      ) {
        res.locals.reason = 'invalid_score';
        return res
          .status(400)
          .json({
            success: false,
            message: "Scores must be non-negative numbers",
          });
      }

      const existing = await Prediction.findOne({
        where: { userId, fixtureId },
      });
      if (existing) {
        res.locals.reason = 'duplicate_pick';
        return res
          .status(400)
          .json({
            success: false,
            message: "Prediction already exists for this fixture",
          });
      }

      const fixture = await Fixture.findByPk(fixtureId);
      if (!fixture)
        return res
          .status(404)
          .json({ success: false, message: "Fixture not found" });

      res.locals.gameweek = fixture.gameweek;
      if (new Date() > new Date(fixture.deadline)) {
        res.locals.reason = 'deadline_passed';
        return res
          .status(400)
          .json({ success: false, message: "Prediction deadline has passed" });
      }
      if (fixture.status !== "upcoming") {
        res.locals.reason = 'fixture_closed';
        return res
          .status(400)
          .json({
            success: false,
            message: "Cannot predict on fixtures that have started or finished",
          });
      }

      // Double enforcement (one per GW, lock once any double's deadline passes)
      if (isDouble === true) {
        const sameGwFixtures = await Fixture.findAll({
          where: { gameweek: fixture.gameweek },
          attributes: ["id", "deadline", "status"],
        });
        const sameGwIds = sameGwFixtures.map((f) => f.id);

        const existingDoubles = await Prediction.findAll({
          where: { userId, isDouble: true, fixtureId: { [Op.in]: sameGwIds } },
          include: [
            {
              model: Fixture,
              as: "fixture",
              attributes: ["id", "deadline", "status"],
            },
          ],
        });

        const lockedDoubleExists = existingDoubles.some(
          (p) => p.fixture && isFixtureLocked(p.fixture)
        );
        if (lockedDoubleExists) {
          res.locals.reason = 'double_locked';
          return res.status(400).json({
            success: false,
            message:
              "Double pick for this gameweek is locked (an existing double's deadline has passed).",
          });
        }

        // Clear doubles only on UNLOCKED fixtures (allow pre-deadline switching)
        const unlockedIds = sameGwFixtures
          .filter((f) => !isFixtureLocked(f))
          .map((f) => f.id);
        if (unlockedIds.length > 0) {
          await Prediction.update(
            { isDouble: false },
            { where: { userId, fixtureId: { [Op.in]: unlockedIds } } }
          );
        }
      }

      const prediction = await Prediction.create({
        userId,
        fixtureId,
        predictedHomeScore: homeScore,
        predictedAwayScore: awayScore,
        isDouble: Boolean(isDouble),
      });

      Object.assign(res.locals, { predictionId: prediction.id, isDouble: prediction.isDouble });
      return res.json({
        success: true,
        data: prediction,
        message: "Prediction created successfully",
      });
    } catch (error) {
      console.error("Error creating prediction:", error);
      return res
        .status(500)
        .json({ success: false, message: "Internal server error" });
    }
  }

  // Update prediction
  async updatePrediction(req: AuthenticatedRequest, res: Response) {
    try {
      const { id } = req.params;
      const { homeScore, awayScore, isDouble } = req.body;
      const userId = req.user?.id;

      if (!userId)
        return res
          .status(401)
          .json({ success: false, message: "Unauthorized" });

      if (
        homeScore == null ||
        awayScore == null ||
        homeScore < 0 ||
        awayScore < 0
      ) {
        res.locals.reason = 'invalid_score';
        return res
          .status(400)
          .json({
            success: false,
            message: "Scores must be non-negative numbers",
          });
      }

      const prediction = await Prediction.findOne({
        where: { id, userId },
        include: [{ model: Fixture, as: "fixture" }],
      });
      if (!prediction) {
        return res
          .status(404)
          .json({ success: false, message: "Prediction not found" });
      }

      Object.assign(res.locals, { fixtureId: prediction.fixtureId, gameweek: prediction.fixture.gameweek });
      if (new Date() > new Date(prediction.fixture.deadline)) {
        res.locals.reason = 'deadline_passed';
        return res
          .status(400)
          .json({ success: false, message: "Prediction deadline has passed" });
      }
      if (prediction.fixture.status !== "upcoming") {
        res.locals.reason = 'fixture_closed';
        return res.status(400).json({
          success: false,
          message:
            "Cannot update predictions for fixtures that have started or finished",
        });
      }

      // Double enforcement when toggling on
      if (isDouble === true) {
        const sameGwFixtures = await Fixture.findAll({
          where: { gameweek: prediction.fixture.gameweek },
          attributes: ["id", "deadline", "status"],
        });
        const sameGwIds = sameGwFixtures.map((f) => f.id);

        const existingDoubles = await Prediction.findAll({
          where: {
            userId,
            isDouble: true,
            fixtureId: { [Op.in]: sameGwIds },
            id: { [Op.ne]: id },
          },
          include: [
            {
              model: Fixture,
              as: "fixture",
              attributes: ["id", "deadline", "status"],
            },
          ],
        });

        const lockedDoubleExists = existingDoubles.some(
          (p) => p.fixture && isFixtureLocked(p.fixture)
        );
        if (lockedDoubleExists) {
          res.locals.reason = 'double_locked';
          return res.status(400).json({
            success: false,
            message:
              "Double pick for this gameweek is locked (an existing double's deadline has passed).",
          });
        }

        const unlockedIds = sameGwFixtures
          .filter((f) => !isFixtureLocked(f))
          .map((f) => f.id);
        if (unlockedIds.length > 0) {
          await Prediction.update(
            { isDouble: false },
            {
              where: {
                userId,
                fixtureId: { [Op.in]: unlockedIds },
                id: { [Op.ne]: id },
              },
            }
          );
        }
      }

      await prediction.update({
        predictedHomeScore: homeScore,
        predictedAwayScore: awayScore,
        isDouble: Boolean(isDouble),
      });

      res.locals.isDouble = prediction.isDouble;
      return res.json({
        success: true,
        data: prediction,
        message: "Prediction updated successfully",
      });
    } catch (error) {
      console.error("Error updating prediction:", error);
      return res
        .status(500)
        .json({ success: false, message: "Internal server error" });
    }
  }

  // Delete prediction
  async deletePrediction(req: AuthenticatedRequest, res: Response) {
    try {
      const { id } = req.params;
      const userId = req.user?.id;
      if (!userId)
        return res
          .status(401)
          .json({ success: false, message: "Unauthorized" });

      const prediction = await Prediction.findOne({
        where: { id, userId },
        include: [{ model: Fixture, as: "fixture" }],
      });
      if (!prediction) {
        return res
          .status(404)
          .json({ success: false, message: "Prediction not found" });
      }

      Object.assign(res.locals, { fixtureId: prediction.fixtureId, gameweek: prediction.fixture.gameweek });
      if (new Date() > new Date(prediction.fixture.deadline)) {
        res.locals.reason = 'deadline_passed';
        return res
          .status(400)
          .json({
            success: false,
            message: "Cannot delete prediction after deadline",
          });
      }

      await prediction.destroy();
      res.json({ success: true, message: "Prediction deleted successfully" });
    } catch (error) {
      console.error("Error deleting prediction:", error);
      res
        .status(500)
        .json({ success: false, message: "Internal server error" });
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

      res.json({ success: true, data: predictions });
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

      const [results] = await sequelize.query(
        `
        SELECT 
          COALESCE(SUM(p.points), 0) as "totalPoints"
        FROM predictions p
        INNER JOIN fixtures f ON p.fixture_id = f.id
        WHERE p.user_id = :userId AND f.gameweek = :gameweek
      `,
        {
          replacements: { userId, gameweek: parseInt(gameweek) },
          type: QueryTypes.SELECT,
        }
      );

      const totalPoints =
        results && (results as any).totalPoints
          ? parseInt((results as any).totalPoints, 10)
          : 0;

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

      // Get the target user's predictions for this gameweek
      const predictions = await Prediction.findAll({
        where: { userId: parseInt(userId) },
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

      // Calculate total points for this gameweek
      const totalPoints = predictions.reduce(
        (sum, prediction) => sum + (prediction.points || 0),
        0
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
          totalPoints,
        },
      });
    } catch (error) {
      console.error("Error getting other user predictions:", error);
      return res
        .status(500)
        .json({ success: false, message: "Internal server error" });
    }
  }

  // Basic leaderboard
  async getLeaderboard(req: AuthenticatedRequest, res: Response) {
    try {
      const userId = req.user?.id;
      
      // Get all users with their points for ranking
      const [allResults] = await sequelize.query(`
        SELECT 
          u.id,
          u.username,
          COALESCE(SUM(p.points), 0) as "totalPoints"
        FROM users u
        LEFT JOIN predictions p ON u.id = p.user_id
        GROUP BY u.id, u.username
        HAVING COALESCE(SUM(p.points), 0) > 0
        ORDER BY "totalPoints" DESC, u.username ASC
      `);

      const allUsers = (allResults as any[]).map((user: any, index: number) => ({
        userId: user.id,
        username: user.username,
        totalPoints: parseInt(user.totalPoints || 0, 10),
        rank: index + 1,
      }));

      // Get top 10 users
      const top10 = allUsers.slice(0, 10);
      
      // Find current user's position
      const currentUser = allUsers.find(user => user.userId === userId);
      
      // If current user exists and is not in top 10, add them to the results
      if (currentUser && currentUser.rank > 10) {
        top10.push(currentUser);
      }

      return res.status(200).json({ success: true, data: top10 });
    } catch (error) {
      console.error("Error getting leaderboard:", error);
      return res
        .status(500)
        .json({ success: false, message: "Internal server error" });
    }
  }
}

export const predictionsController = new PredictionsController();

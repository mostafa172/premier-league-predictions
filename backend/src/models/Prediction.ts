/* filepath: backend/src/models/Prediction.ts */
import { DataTypes, Model, Optional } from "sequelize";
import { sequelize } from "../config/sequelize";
import { FixtureStatus } from "./Fixture";
import { type BonusChoice, matchesBonus } from "../services/bonuses/choices";
import { matchPoints, versionForGameweek } from "../services/scoring";

export const SPECIALS = [
  "triple", "twin_double", "sniper", "precision",
  "second_chance", "bonus_boost",
] as const;
export type Special = typeof SPECIALS[number];

interface PredictionAttributes {
  id: number;
  userId: number;
  fixtureId: number;
  predictedHomeScore: number;
  predictedAwayScore: number;
  points: number;
  bonusPick: BonusChoice["points"] | null;
  bonusPoints: number;
  special: Special | null;
  backupHome: number | null;
  backupAway: number | null;
  secondBonusPick: BonusChoice["points"] | null;
  isDouble: boolean;
  createdAt: Date;
  updatedAt: Date;
}

interface PredictionCreationAttributes
  extends Optional<
    PredictionAttributes,
    "id" | "points" | "bonusPick" | "bonusPoints" | "isDouble" | "createdAt" | "updatedAt" |
    "special" | "backupHome" | "backupAway" | "secondBonusPick"
  > {}

export class Prediction
  extends Model<PredictionAttributes, PredictionCreationAttributes>
  implements PredictionAttributes
{
  public id!: number;
  public userId!: number;
  public fixtureId!: number;
  public predictedHomeScore!: number;
  public predictedAwayScore!: number;
  public points!: number;
  public bonusPick!: PredictionAttributes["bonusPick"];
  public bonusPoints!: number;
  public special!: Special | null;
  public backupHome!: number | null;
  public backupAway!: number | null;
  public secondBonusPick!: PredictionAttributes["secondBonusPick"];
  public isDouble!: boolean;
  public readonly createdAt!: Date;
  public readonly updatedAt!: Date;

  // Association properties
  public fixture?: any;
  public user?: any;

  // Classic scoring API retained for GW1–18 regression checks.
  public static calculatePoints(
    predictedHome: number,
    predictedAway: number,
    actualHome: number,
    actualAway: number,
    isDouble: boolean = false
  ): number {
    return matchPoints("classic", predictedHome, predictedAway, actualHome, actualAway, isDouble);
  }

  private scoreMatch(version: ReturnType<typeof versionForGameweek>, special: Special | null,
                     home: number, away: number): number {
    const base = (h: number, a: number) => matchPoints(version, h, a, home, away, false);
    let best = base(this.predictedHomeScore, this.predictedAwayScore);
    if (special === "second_chance" && this.backupHome != null && this.backupAway != null) {
      best = Math.max(best, base(this.backupHome, this.backupAway));
    }

    const multiplier = special === "triple" ? 3 : (special === "twin_double" || this.isDouble ? 2 : 1);
    const multiplied = best * multiplier;
    if (special === "sniper" && home === this.predictedHomeScore && away === this.predictedAwayScore) {
      return multiplied + 6;
    }
    if (special === "precision" && home - away === this.predictedHomeScore - this.predictedAwayScore) {
      return multiplied + 4;
    }
    return multiplied;
  }

  private scoreBonuses(choices: BonusChoice[], special: Special | null): number {
    const { homeScore, awayScore, halftimeHome, halftimeAway } = this.fixture;
    const reward = (pick: BonusChoice["points"] | null) => {
      const choice = choices.find(c => c.points === pick);
      return choice && matchesBonus(choice, homeScore, awayScore, halftimeHome, halftimeAway)
        ? choice.points : 0;
    };
    const sum = reward(this.bonusPick) + (this.secondBonusPick === this.bonusPick ? 0 : reward(this.secondBonusPick));
    return special === "bonus_boost" ? sum * 2 : sum;
  }

  // Both settlement paths must use the fixture's rules, even for late corrections.
  private async settleFinishedFixture(): Promise<boolean> {
    const fixture = this.fixture;
    if (fixture?.status !== FixtureStatus.FINISHED ||
        fixture.homeScore == null || fixture.awayScore == null) return false;

    const version = fixture.scoringVersion ?? versionForGameweek(fixture.gameweek);
    const eligible = version === "gw19" && !fixture.bonusDeferred;
    const special = eligible ? this.special : null;
    const scorePoints = this.scoreMatch(version, special, fixture.homeScore, fixture.awayScore);
    const bonusPoints = eligible && fixture.bonusMenu
      ? this.scoreBonuses(fixture.bonusMenu.choices, special)
      : 0;
    const points = scorePoints + bonusPoints;
    if (this.points === points && (this.bonusPoints ?? 0) === bonusPoints) return false;
    await this.update({ points, bonusPoints });
    return true;
  }

  // Static method to recalculate all prediction points
  public static async recalculateAllPoints(): Promise<number> {
    try {
      console.log("🔄 Starting to recalculate all prediction points...");

      // Get all predictions with their fixture results (using proper enum)
      const predictions = await Prediction.findAll({
        include: [
          {
            model: sequelize.models.Fixture,
            as: "fixture",
            where: {
              status: FixtureStatus.FINISHED, // Use enum instead of string
            },
            attributes: [
              "id", "gameweek", "scoringVersion", "homeScore", "awayScore", "status",
              "halftimeHome", "halftimeAway", "bonusMenu", "bonusDeferred",
            ],
          },
        ],
      });

      console.log(`📊 Found ${predictions.length} predictions to recalculate`);

      let updatedCount = 0;

      // Process predictions in batches to avoid overwhelming the database
      const batchSize = 100;
      for (let i = 0; i < predictions.length; i += batchSize) {
        const batch = predictions.slice(i, i + batchSize);

        const changes = await Promise.all(batch.map(p => p.settleFinishedFixture()));
        updatedCount += changes.filter(Boolean).length;
        console.log(
          `✅ Processed batch ${Math.floor(i / batchSize) + 1} of ${Math.ceil(
            predictions.length / batchSize
          )}`
        );
      }

      console.log(
        `🎯 Recalculation complete! Updated ${updatedCount} predictions`
      );
      return updatedCount;
    } catch (error) {
      console.error("❌ Error recalculating prediction points:", error);
      throw error;
    }
  }

  // Instance method to calculate and update points for this prediction
  public async calculateAndUpdatePoints(): Promise<void> {
    try {
      // Load the fixture if not already loaded
      if (!this.fixture) {
        await this.reload({
          include: [
            {
              model: sequelize.models.Fixture,
              as: "fixture",
            },
          ],
        });
      }

      await this.settleFinishedFixture();
    } catch (error) {
      console.error("Error calculating points for prediction:", error);
      throw error;
    }
  }
}

Prediction.init(
  {
    id: {
      type: DataTypes.INTEGER,
      autoIncrement: true,
      primaryKey: true,
    },
    userId: {
      type: DataTypes.INTEGER,
      allowNull: false,
      field: "user_id",
      references: {
        model: "users",
        key: "id",
      },
    },
    fixtureId: {
      type: DataTypes.INTEGER,
      allowNull: false,
      field: "fixture_id",
      references: {
        model: "fixtures",
        key: "id",
      },
    },
    predictedHomeScore: {
      type: DataTypes.INTEGER,
      allowNull: false,
      field: "predicted_home_score",
    },
    predictedAwayScore: {
      type: DataTypes.INTEGER,
      allowNull: false,
      field: "predicted_away_score",
    },
    points: {
      type: DataTypes.INTEGER,
      defaultValue: 0,
    },
    bonusPick: {
      type: DataTypes.SMALLINT,
      field: "bonus_pick",
      allowNull: true,
      defaultValue: null,
      validate: { isIn: [[1, 2, 3]] },
    },
    bonusPoints: {
      type: DataTypes.SMALLINT,
      field: "bonus_points",
      allowNull: false,
      defaultValue: 0,
    },
    special: {
      type: DataTypes.TEXT,
      allowNull: true,
      defaultValue: null,
      validate: { isIn: [[...SPECIALS]] },
    },
    backupHome: {
      type: DataTypes.SMALLINT,
      field: "backup_home",
      allowNull: true,
      defaultValue: null,
      validate: { isInt: true, min: 0, max: 20 },
    },
    backupAway: {
      type: DataTypes.SMALLINT,
      field: "backup_away",
      allowNull: true,
      defaultValue: null,
      validate: { isInt: true, min: 0, max: 20 },
    },
    secondBonusPick: {
      type: DataTypes.SMALLINT,
      field: "second_bonus_pick",
      allowNull: true,
      defaultValue: null,
      validate: { isIn: [[1, 2, 3]] },
    },
    isDouble: {
      type: DataTypes.BOOLEAN,
      defaultValue: false,
      field: "is_double",
    },
    createdAt: {
      type: DataTypes.DATE,
      allowNull: false,
      field: "created_at",
    },
    updatedAt: {
      type: DataTypes.DATE,
      allowNull: false,
      field: "updated_at",
    },
  },
  {
    sequelize,
    modelName: "Prediction",
    tableName: "predictions",
    underscored: true,
    timestamps: true,
  }
);

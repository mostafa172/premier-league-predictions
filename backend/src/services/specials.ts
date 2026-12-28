import { Op, QueryTypes } from 'sequelize';
import { sequelize } from '../config/sequelize';
import { Fixture } from '../models/Fixture';
import { Prediction, SPECIALS, Special } from '../models/Prediction';
import { User } from '../models/User';

export class AllocationError extends Error {}

export class StaleMenuError extends AllocationError {}

interface Draft {
  fixtureId: number;
  homeScore: number;
  awayScore: number;
  isDouble: boolean;
  bonusPick: 1 | 2 | 3 | null;
  expectedPicks?: number[];
  bonusPublishedAt?: string;
  special: Special | null;
  secondBonusPick: 1 | 2 | 3 | null;
  backupHome: number | null;
  backupAway: number | null;
}

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new AllocationError(message);
}

const score = (value: unknown) => typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 20;

export function validateTarget(row: Draft, fixture: Fixture) {
  check(fixture.gameweek >= 19 && !fixture.bonusDeferred && fixture.status === 'upcoming'
    && +new Date(fixture.matchDate) > Date.now() && +new Date(fixture.deadline) > Date.now(),
    'A match has locked or is unavailable. Refresh your predictions.');
  check(score(row.homeScore) && score(row.awayScore), 'Enter whole scores from 0 to 20.');
  check(typeof row.isDouble === 'boolean' && (row.special === null || SPECIALS.includes(row.special)),
    'Invalid special or double.');
  if (row.special === 'second_chance') {
    check(score(row.backupHome) && score(row.backupAway) &&
      (row.homeScore !== row.backupHome || row.awayScore !== row.backupAway),
      'Second Chance needs two different scorelines.');
  } else {
    check(row.backupHome === null && row.backupAway === null, 'Only Second Chance permits a backup score.');
  }
  const menu = fixture.bonusMenu;
  for (const tier of [row.bonusPick, row.secondBonusPick]) {
    if (tier === null) continue;
    if (!menu || menu.publishedAt !== row.bonusPublishedAt || !menu.choices.some(c => c.points === tier)) {
      throw new StaleMenuError('Your bonus menu has changed. Refresh your predictions.');
    }
  }
  check(row.secondBonusPick === null || (row.bonusPick && row.bonusPick !== row.secondBonusPick),
    'Choose up to two different bonuses per match.');
  if (row.special === 'bonus_boost') check(row.bonusPick, 'Choose a bonus to boost.');
}

type Allocation = Pick<Draft, 'fixtureId' | 'isDouble' | 'special'> & Partial<Pick<Draft, 'bonusPick' | 'secondBonusPick'>>;

// Include previously saved picks, especially locked allocations omitted from the request.
export function validateWeek(picks: Allocation[], reserved: Set<Special>) {
  check(new Set(picks.map(p => p.fixtureId)).size === picks.length, "Choose distinct fixtures.");
  const used = picks.reduce((sum, p) => sum + Number(p.bonusPick != null) + Number(p.secondBonusPick != null), 0);
  check(used <= 10, 'Choose at most 10 bonuses per gameweek, including locked picks.');
  const selected = picks.filter(p => p.special);
  const special = selected[0]?.special;
  const twin = special === 'twin_double';
  if (special) {
    check(!reserved.has(special), 'That special is already assigned to another gameweek.');
    check(selected.length === (twin ? 2 : 1) && selected.every(p => p.special === special),
      'Choose one special per gameweek. Twin Double needs two different matches.');
    if (twin || special === 'triple') check(selected.every(p => p.isDouble), 'The multiplier must stay on its target.');
  }
  check(picks.filter(p => p.isDouble).length <= (twin ? 2 : 1), 'Your weekly double is already in use.');
}

export async function inventory(userId: number) {
  await sequelize.query('SELECT release_expired_twins()');
  return sequelize.query(`
    SELECT p.special, f.gameweek,
      json_agg(json_build_object('fixtureId', f.id, 'label', h.name || ' v ' || a.name,
        'locked', NOT f.bonus_deferred AND (f.status <> 'upcoming' OR LEAST(f.deadline,f.match_date) <= (now() AT TIME ZONE 'UTC')))
        ORDER BY f.match_date, f.id) AS targets
    FROM predictions p JOIN fixtures f ON f.id = p.fixture_id
    JOIN teams h ON h.id = f.home_team_id JOIN teams a ON a.id = f.away_team_id
    WHERE p.user_id = :userId AND p.special IS NOT NULL
    GROUP BY f.gameweek,p.special ORDER BY f.gameweek DESC`,
    { replacements: { userId }, type: QueryTypes.SELECT });
}

export async function saveWeek(userId: number, gameweek: number, changes: Draft[]) {
  check(Number.isInteger(gameweek) && gameweek >= 19 && gameweek <= 38, 'Choose a gameweek from 19 to 38.');
  check(Array.isArray(changes) && changes.length > 0 && changes.length <= 100 &&
    changes.every(row => Number.isSafeInteger(row?.fixtureId)) &&
    new Set(changes.map(row => row.fixtureId)).size === changes.length, 'Choose distinct fixtures.');
  await sequelize.query('SELECT release_expired_twins()');
  return sequelize.transaction(async transaction => {
    // Use the same user lock as single-prediction edits across all weeks.
    check(await User.findByPk(userId, { attributes: ['id'], transaction, lock: transaction.LOCK.NO_KEY_UPDATE }),
      'Account unavailable.');
    const fixtures = await Fixture.findAll({ where: { gameweek }, order: [['id', 'ASC']], transaction, lock: transaction.LOCK.SHARE });
    const matches = new Map(fixtures.map(f => [f.id, f]));
    const picks = await Prediction.findAll({ where: { userId, [Op.or]: [
      { fixtureId: { [Op.in]: [...matches.keys()] } }, { special: { [Op.ne]: null } },
    ] }, transaction });
    const reserved = new Set<Special>();
    const current = new Map<number, Prediction>();
    for (const p of picks) {
      if (matches.has(p.fixtureId)) current.set(p.fixtureId, p);
      else if (p.special) reserved.add(p.special);
    }
    const merged = new Map<number, Allocation>(current);
    for (const row of changes) {
      const f = matches.get(row.fixtureId);
      check(f, 'Fixture does not belong to this gameweek.');
      validateTarget(row, f);
      const old = current.get(row.fixtureId);
      if (row.expectedPicks !== undefined) {
        const saved = [old?.bonusPick, old?.secondBonusPick].filter(t => t != null);
        check(Array.isArray(row.expectedPicks) && saved.length === row.expectedPicks.length &&
          saved.every((t, i) => t === row.expectedPicks![i]), 'Bonuses changed elsewhere. Refresh before saving.');
      }
      merged.set(row.fixtureId, row);
    }
    const replacingDouble = changes.some(row => row.isDouble);
    validateWeek([...merged.values()].filter(p => !matches.get(p.fixtureId)?.bonusDeferred ||
      (p.special === 'twin_double' && !replacingDouble)), reserved);

    // A postponed Twin Double target is not editable, but its slot may move.
    const displaced = picks.filter(p => matches.get(p.fixtureId)?.bonusDeferred && p.isDouble);
    if (replacingDouble) {
      for (const old of displaced) await old.update({ isDouble: false, special: null }, { transaction });
    }
    // Remove old allocations first so a switch never leaves two copies of a special.
    for (const row of changes) {
      const old = current.get(row.fixtureId);
      if (old?.special && old.special !== row.special) {
        await old.update({ special: null, backupHome: null, backupAway: null }, { transaction });
      }
    }
    for (const row of changes) {
      const old = current.get(row.fixtureId);
      const values = {
        predictedHomeScore: row.homeScore, predictedAwayScore: row.awayScore,
        isDouble: row.isDouble, special: row.special, bonusPick: row.bonusPick,
        secondBonusPick: row.secondBonusPick, backupHome: row.backupHome, backupAway: row.backupAway,
      };
      if (old) await old.update(values, { transaction });
      else await Prediction.create({ ...values, fixtureId: row.fixtureId, userId }, { transaction });
    }
    for (const row of changes) validateTarget(row, matches.get(row.fixtureId)!);
    return Prediction.findAll({ where: { userId, fixtureId: { [Op.in]: [...matches.keys()] } }, transaction });
  });
}

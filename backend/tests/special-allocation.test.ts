import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Fixture, FixtureStatus } from '../src/models/Fixture';
import type { Special } from '../src/models/Prediction';
import { AllocationError, validateTarget, validateWeek } from '../src/services/specials';

type Draft = Parameters<typeof validateTarget>[0];
const publishedAt = '2026-12-30T12:00:00Z';
const now = new Date('2026-12-31T12:00:00Z');
const kickoff = new Date('2026-12-31T13:00:00Z');
const draft: Draft = {
  fixtureId: 1, homeScore: 2, awayScore: 0, special: null, isDouble: false,
  backupHome: null, backupAway: null, bonusPick: null, secondBonusPick: null,
};

function fixture() {
  return Fixture.build({
    id: 1, homeTeamId: 1, awayTeamId: 2, gameweek: 19, status: FixtureStatus.UPCOMING,
    matchDate: kickoff, deadline: kickoff, bonusDeferred: false,
    bonusMenu: {
      model: 'league-v1', publishedAt,
      choices: [
        { kind: 'total_at_least', threshold: 2, points: 1, probability: .7 },
        { kind: 'both_score', points: 2, probability: .42 },
        { kind: 'total_exact', threshold: 3, points: 3, probability: .2 },
      ],
    },
  });
}

describe('validateTarget', () => {
  beforeEach(() => { vi.useFakeTimers({ now }); });
  afterEach(() => { vi.useRealTimers(); });

  it.each([
    { gameweek: 18 }, { bonusDeferred: true }, { status: FixtureStatus.LIVE },
    { status: FixtureStatus.FINISHED }, { matchDate: now }, { deadline: now },
  ])('rejects an unavailable fixture %j', patch => {
    expect(() => validateTarget(draft, Object.assign(fixture(), patch))).toThrow(AllocationError);
  });

  it('accepts both score boundaries and permits predictions without a menu', () => {
    const match = fixture();
    match.bonusMenu = null;
    validateTarget({ ...draft, homeScore: 0, awayScore: 20 }, match);
    expect(() => validateTarget({ ...draft, bonusPick: 1, bonusPublishedAt: publishedAt }, match))
      .toThrow(AllocationError);
  });

  it.each([
    { homeScore: -1 }, { awayScore: 21 }, { homeScore: 1.5 }, { awayScore: '1' },
    { isDouble: 1 }, { special: 'wildcard' }, { backupHome: 0 }, { backupAway: 0 },
  ])('rejects malformed inputs %j', patch => {
    expect(() => validateTarget({ ...draft, ...patch } as Draft, fixture())).toThrow(AllocationError);
  });

  it('requires a complete, valid, distinct backup for Second Chance', () => {
    const second: Draft = { ...draft, special: 'second_chance', backupHome: 2, backupAway: 1 };
    validateTarget(second, fixture());
    validateTarget({ ...second, backupHome: 0, backupAway: 0 }, fixture());
    for (const patch of [{ backupAway: 0 }, { backupHome: null }, { backupAway: null },
      { backupHome: -1 }, { backupAway: 21 }, { backupHome: 1.5 }]) {
      expect(() => validateTarget({ ...second, ...patch }, fixture())).toThrow(AllocationError);
    }
  });

  it('checks publication and both tiers against the current menu', () => {
    const twin: Draft = {
      ...draft, special: null, bonusPick: 1, secondBonusPick: 3, bonusPublishedAt: publishedAt,
    };
    const match = fixture();
    validateTarget(twin, match);
    for (const bonusPublishedAt of [undefined, 'stale']) {
      expect(() => validateTarget({ ...twin, bonusPublishedAt }, match)).toThrow(AllocationError);
    }
    match.bonusMenu!.choices.pop();
    expect(() => validateTarget(twin, match)).toThrow(AllocationError);
    expect(() => validateTarget({ ...twin, bonusPick: 3, secondBonusPick: 1 }, match)).toThrow(AllocationError);
  });

  it('counts both picks and includes omitted locked rows in the weekly limit', () => {
    const rows = Array.from({length: 5}, (_, i) => ({...draft, fixtureId: i, bonusPick: 1, secondBonusPick: 2} as Draft));
    validateWeek(rows, new Set());
    expect(() => validateWeek([...rows, {...draft, fixtureId: 12, bonusPick: 1}], new Set())).toThrow(/10 bonuses/);
  });

  it('allows two distinct picks with or without a boost and requires a pick to boost', () => {
    const boost: Draft = { ...draft, special: 'bonus_boost', bonusPick: 2, bonusPublishedAt: publishedAt };
    validateTarget(boost, fixture());
    validateTarget({...boost, secondBonusPick: 3}, fixture());
    const invalid: Partial<Draft>[] = [
      { bonusPick: null }, { secondBonusPick: 2 }, { special: null, bonusPick: null, secondBonusPick: 1 },
    ];
    for (const patch of invalid) {
      expect(() => validateTarget({ ...boost, ...patch }, fixture())).toThrow(AllocationError);
    }
  });
});

const pick = (fixtureId: number, special: Special | null = null, isDouble = false) =>
  ({ fixtureId, special, isDouble });

describe('validateWeek', () => {
  const first = pick(1, 'twin_double', true);
  const second = pick(2, 'twin_double', true);
  const regular = pick(3, null, true);

  it('allows no special and at most one regular double', () => {
    validateWeek([], new Set());
    validateWeek([pick(1), regular], new Set());
    expect(() => validateWeek([pick(1, null, true), regular], new Set())).toThrow(AllocationError);
  });

  it.each(['sniper', 'precision', 'second_chance', 'bonus_boost'] as const)
    ('allows %s to share or split targets with the regular double', special => {
      validateWeek([pick(1, special, true)], new Set());
      validateWeek([pick(1, special), regular], new Set());
      expect(() => validateWeek([pick(1, special, true), regular], new Set())).toThrow(AllocationError);
    });

  it('enforces reservations and one special per week including saved picks', () => {
    const saved = pick(1, 'sniper');
    validateWeek([saved], new Set(['precision']));
    expect(() => validateWeek([saved], new Set(['sniper']))).toThrow(AllocationError);
    expect(() => validateWeek([first, second], new Set(['twin_double']))).toThrow(AllocationError);
    expect(() => validateWeek([saved, pick(2, 'sniper')], new Set())).toThrow(AllocationError);
    expect(() => validateWeek([saved, pick(2, 'precision')], new Set())).toThrow(AllocationError);
  });

  it('requires Triple to replace the regular double', () => {
    validateWeek([pick(1, 'triple', true)], new Set());
    expect(() => validateWeek([pick(1, 'triple'), regular], new Set())).toThrow(AllocationError);
    expect(() => validateWeek([pick(1, 'triple', true), regular], new Set())).toThrow(AllocationError);
  });

  it('requires exactly two distinct doubled Twin Double fixtures', () => {
    validateWeek([first, second, pick(3)], new Set());
    validateWeek([first, pick(3, 'twin_double', true)], new Set());
    for (const invalid of [
      [first], [first, { ...first }], [first, regular], [first, pick(2, 'twin_double')],
      [first, pick(2, 'triple', true)], [first, second, pick(3, 'twin_double', true)],
      [first, second, regular],
    ]) {
      expect(() => validateWeek(invalid, new Set())).toThrow(AllocationError);
    }
  });
});

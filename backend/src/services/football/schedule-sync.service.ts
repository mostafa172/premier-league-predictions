import { Op } from 'sequelize';
import { Fixture, FixtureStatus } from '../../models/Fixture';
import {
  FootballProvider,
  ProviderMatch,
  ProviderMatchStatus,
} from '../../integrations/football';
import { SyncReport, record, warn } from './sync-report';
import { TeamResolver } from './team-mapping.service';

const MIN_GAMEWEEK = 1;
const MAX_GAMEWEEK = 38;

export interface ScheduleSyncOptions {
  dryRun: boolean;
  /** Gameweeks past the current one that may be written. */
  horizon: number;
  season?: string;
  /**
   * Create matches the provider has already played. Off by default: the sync
   * exists to keep upcoming gameweeks accurate, not to import history, and a
   * backfilled gameweek would show up as missed predictions for everyone.
   */
  backfillFinished?: boolean;
}

const PROVIDER_TO_FIXTURE_STATUS: Record<
  ProviderMatchStatus,
  FixtureStatus | null
> = {
  upcoming: FixtureStatus.UPCOMING,
  live: FixtureStatus.LIVE,
  finished: FixtureStatus.FINISHED,
  // Deferred fixtures keep the existing status enum and a separate flag.
  postponed: null,
  cancelled: null,
};

export const matchLabel = (match: ProviderMatch): string =>
  `GW${match.matchday ?? '?'} ${match.homeTeam.tla || match.homeTeam.name}` +
  ` vs ${match.awayTeam.tla || match.awayTeam.name}`;

/**
 * A fixture is frozen once it has been played: rewriting it would change
 * historical scores and every prediction scored against them.
 */
export const isFrozen = (fixture: Fixture): boolean =>
  fixture.status === FixtureStatus.FINISHED &&
  fixture.homeScore != null &&
  fixture.awayScore != null;

/** A schedule or hourly retry can fill a missing split, never overwrite
 * a frozen final or a concurrent correction. The next publication pass
 * settles pending awards even if this job stops after the write. */
export async function fillMissingHalftime(
  fixture: Fixture,
  match: ProviderMatch,
  report: SyncReport,
  options: { dryRun: boolean }
): Promise<Fixture | undefined> {
  if ((fixture.competitionCode ?? 'PL') !== 'PL' || match.competitionCode !== 'PL' ||
      match.status !== 'finished' || match.halftimeHome == null || match.halftimeAway == null ||
      fixture.homeScore == null || fixture.awayScore == null ||
      fixture.homeScore !== match.homeScore || fixture.awayScore !== match.awayScore) return;

  const label = matchLabel(match);
  if (options.dryRun) {
    record(report, 'update', label, 'would fill missing halftime score');
    return;
  }
  const [, [saved]] = await Fixture.update({
    halftimeHome: match.halftimeHome, halftimeAway: match.halftimeAway,
  }, {
    where: {
      id: fixture.id, status: FixtureStatus.FINISHED, externalId: match.externalId,
      syncSource: fixture.syncSource, homeScore: fixture.homeScore, awayScore: fixture.awayScore,
      halftimeHome: { [Op.is]: null },
    },
    returning: true,
  });
  if (saved) record(report, 'update', label, 'filled missing halftime score');
  return saved;
}

/** Formats a kickoff for change logs without dragging in a date library. */
const fmt = (date: Date): string => date.toISOString().replace('.000Z', 'Z');

export const syncSchedule = async (
  provider: FootballProvider,
  competition: string,
  report: SyncReport,
  options: ScheduleSyncOptions
): Promise<void> => {
  const meta = await provider.getCompetition(competition, options.season);

  // The provider's current matchday anchors the window. Falling back to the
  // furthest gameweek we already hold keeps cup competitions usable.
  const anchor = meta.currentMatchday ?? (await currentLocalGameweek());
  const lastGameweek = Math.min(anchor + options.horizon, MAX_GAMEWEEK);

  const matches = await provider.listMatches({
    competition,
    season: options.season,
  });
  report.apiRequests = provider.requestCount;

  // The schedule already contains the season's played games. Reuse these
  // for historical forecasts and to recover missing splits beyond the
  // reconcile window without creating fixtures or changing frozen scores.
  if (competition === 'PL') {
    const played = matches.filter(m => m.competitionCode === competition &&
      m.status === 'finished' && m.halftimeHome != null && m.halftimeAway != null);
    if (played.length) {
      const byId = new Map(played.map(m => [m.externalId, m]));
      const missing = await Fixture.findAll({
        where: {
          syncSource: provider.name,
          externalId: { [Op.in]: [...byId.keys()] },
          status: FixtureStatus.FINISHED,
          halftimeHome: { [Op.is]: null },
        },
      });
      for (const fixture of missing) {
        const match = fixture.externalId != null && byId.get(fixture.externalId);
        if (match) await fillMissingHalftime(fixture, match, report, options);
      }
    }
  }

  const inWindow = matches.filter(
    (match) =>
      match.matchday != null &&
      match.matchday >= Math.max(anchor, MIN_GAMEWEEK) &&
      match.matchday <= lastGameweek
  );

  // A rearranged match may keep its old matchday. Reuse the full schedule
  // response for known fixtures without importing previous rounds.
  const earlier = matches.filter(match => match.matchday != null && match.matchday < anchor);
  if (earlier.length) {
    const known = await Fixture.findAll({
      where: {
        syncSource: provider.name,
        externalId: { [Op.in]: earlier.map(match => match.externalId) },
        status: { [Op.ne]: FixtureStatus.FINISHED },
      },
    });
    const byId = new Map(earlier.map(match => [match.externalId, match]));
    for (const fixture of known) {
      const match = fixture.externalId != null && byId.get(fixture.externalId);
      if (match && (fixture.bonusDeferred || isDeferred(match))) {
        await updateFixture(match, provider.name, fixture, report, options);
      }
    }
  }

  const skippedCup = matches.filter((match) => match.matchday == null).length;
  if (skippedCup > 0) {
    warn(
      report,
      `${skippedCup} match(es) have no matchday and cannot map to a gameweek.`
    );
  }

  if (inWindow.length === 0) {
    warn(
      report,
      `No matches between gameweek ${anchor} and ${lastGameweek} for ${competition}.`
    );
    return;
  }

  const resolver = await TeamResolver.load();

  for (const match of inWindow) {
    await syncMatch(match, provider.name, resolver, report, options, anchor);
  }
};

const currentLocalGameweek = async (): Promise<number> => {
  const unfinished = await Fixture.findOne({
    where: { status: { [Op.ne]: FixtureStatus.FINISHED }, bonusDeferred: false },
    order: [['gameweek', 'ASC']],
  });
  if (unfinished) return unfinished.gameweek;

  const last = await Fixture.findOne({ order: [['gameweek', 'DESC']] });
  return last ? Math.min(last.gameweek + 1, MAX_GAMEWEEK) : MIN_GAMEWEEK;
};

const syncMatch = async (
  match: ProviderMatch,
  source: string,
  resolver: TeamResolver,
  report: SyncReport,
  options: ScheduleSyncOptions,
  anchor: number
): Promise<void> => {
  const label = matchLabel(match);
  if (match.status === 'cancelled') {
    const owned = await Fixture.findOne({ where: { syncSource: source, externalId: match.externalId } });
    if (owned && !isFrozen(owned)) {
      await updateFixture(match, source, owned, report, options);
    } else {
      warn(report, `${label} is cancelled at the provider.`);
      record(report, 'skip', label, 'cancelled at provider');
    }
    return;
  }

  const homeTeam = await resolver.resolve(match.homeTeam, source, report, {
    dryRun: options.dryRun,
    createMissing: true,
  });
  const awayTeam = await resolver.resolve(match.awayTeam, source, report, {
    dryRun: options.dryRun,
    createMissing: true,
  });

  if (!homeTeam || !awayTeam) {
    record(
      report,
      'skip',
      label,
      'one of these clubs has no team row and could not be created'
    );
    return;
  }

  const existing = await findLocalFixture(match, source, homeTeam.id, awayTeam.id);

  if (!existing) {
    await createFixture(match, source, homeTeam.id, awayTeam.id, report, options);
    return;
  }

  if (isFrozen(existing)) {
    record(
      report,
      'skip',
      label,
      'already finished locally, left untouched to protect its scores'
    );
    return;
  }

  if (existing.gameweek < anchor && !existing.bonusDeferred && !isDeferred(match)) {
    record(
      report,
      'skip',
      label,
      `local gameweek ${existing.gameweek} is behind the window`
    );
    return;
  }

  await updateFixture(match, source, existing, report, options);
};

/**
 * Identity is the provider match id. When we have not seen a match before we
 * look for a manually entered row for the same two clubs and adopt it, so a
 * fixture you typed in by hand never gets a synced duplicate.
 */
const findLocalFixture = async (
  match: ProviderMatch,
  source: string,
  homeTeamId: number,
  awayTeamId: number
): Promise<Fixture | null> => {
  const owned = await Fixture.findOne({
    where: { syncSource: source, externalId: match.externalId },
  });
  if (owned) return owned;

  const candidates = await Fixture.findAll({
    where: { homeTeamId, awayTeamId, externalId: null as any },
    order: [['gameweek', 'ASC']],
  });
  if (candidates.length === 0) return null;

  // Prefer the row already filed under the provider's gameweek.
  return (
    candidates.find((row) => row.gameweek === match.matchday) || candidates[0]
  );
};

const isDeferred = (match: ProviderMatch) =>
  match.status === 'postponed' || match.status === 'cancelled';

const createFixture = async (
  match: ProviderMatch,
  source: string,
  homeTeamId: number,
  awayTeamId: number,
  report: SyncReport,
  options: ScheduleSyncOptions
): Promise<void> => {
  const label = matchLabel(match);
  const status =
    PROVIDER_TO_FIXTURE_STATUS[match.status] ?? FixtureStatus.UPCOMING;

  if (match.status === 'finished' && !options.backfillFinished) {
    record(
      report,
      'skip',
      label,
      'already played and not in our database; use --backfill to import it'
    );
    return;
  }

  if (match.status === 'postponed') {
    warn(report, `${label} is postponed at the provider; created as upcoming.`);
  }

  if (options.dryRun) {
    record(report, 'create', label, `would create, kickoff ${fmt(match.kickoff)}`);
    return;
  }

  // A running score is never a final result, even for a newly imported row.
  await Fixture.create({
    homeTeamId,
    awayTeamId,
    matchDate: match.kickoff,
    deadline: match.kickoff,
    gameweek: match.matchday as number,
    bonusDeferred: isDeferred(match),
    status,
    homeScore: status === FixtureStatus.FINISHED ? match.homeScore ?? undefined : undefined,
    awayScore: status === FixtureStatus.FINISHED ? match.awayScore ?? undefined : undefined,
    halftimeHome: status === FixtureStatus.FINISHED ? match.halftimeHome : undefined,
    halftimeAway: status === FixtureStatus.FINISHED ? match.halftimeAway : undefined,
    competitionCode: match.competitionCode,
    externalId: match.externalId,
    syncSource: source,
    lastSyncedAt: new Date(),
  });

  record(report, 'create', label, `created, kickoff ${fmt(match.kickoff)}`);
};

/**
 * Only scheduling data is updated here. Status and scores belong to the live
 * and reconcile jobs, which have their own guards.
 */
const updateFixture = async (
  match: ProviderMatch,
  source: string,
  fixture: Fixture,
  report: SyncReport,
  options: ScheduleSyncOptions
): Promise<void> => {
  const label = matchLabel(match);
  const adopting = fixture.externalId == null;
  const changes: string[] = [];
  const patch: Record<string, unknown> = {};

  const deferred = isDeferred(match);
  if (deferred) warn(report, `${label} is ${match.status} at the provider.`);
  if (Boolean(fixture.bonusDeferred) !== deferred ||
      (deferred && fixture.status === FixtureStatus.LIVE)) {
    changes.push(deferred ? 'fixture deferred' : 'fixture restored');
    patch.bonusDeferred = deferred;
    if (deferred) patch.status = FixtureStatus.UPCOMING;
  }

  if (!deferred && fixture.matchDate.getTime() !== match.kickoff.getTime()) {
    changes.push(`kickoff ${fmt(fixture.matchDate)} -> ${fmt(match.kickoff)}`);
    // The deadline follows the kickoff by design.
    patch.matchDate = match.kickoff;
    patch.deadline = match.kickoff;
  }

  if (!deferred && fixture.gameweek !== match.matchday) {
    changes.push(`gameweek ${fixture.gameweek} -> ${match.matchday}`);
    patch.gameweek = match.matchday;
  }

  if (adopting) {
    patch.externalId = match.externalId;
    patch.syncSource = source;
    patch.competitionCode = match.competitionCode;
  }

  if (!adopting && changes.length === 0) {
    report.skipped += 1;
    return;
  }

  if (options.dryRun) {
    record(
      report,
      adopting ? 'adopt' : 'update',
      label,
      adopting
        ? `would adopt fixture #${fixture.id}` +
            (changes.length ? ` and apply ${changes.join(', ')}` : '')
        : `would apply ${changes.join(', ')}`
    );
    return;
  }

  patch.lastSyncedAt = new Date();
  await fixture.update(patch);

  record(
    report,
    adopting ? 'adopt' : 'update',
    label,
    adopting
      ? `adopted fixture #${fixture.id}` +
          (changes.length ? `, ${changes.join(', ')}` : '')
      : changes.join(', ')
  );
};

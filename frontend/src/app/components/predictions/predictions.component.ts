import { trophyNames, TrophyProgress, WeeklyAward } from '../../models/trophies';
import { BonusSlot, BonusEdit } from '../bonus-pick/bonus-pick.component';
import { Special, SpecialEntry, specialNames, specialInfo } from '../special-inventory/special-inventory.component';
import { playSpecial } from './special-effects';
import { ActivityService } from "../../services/activity.service";
import { Component, EventEmitter, NgZone, OnInit, OnDestroy } from "@angular/core";
import { FormBuilder, FormGroup, FormArray, Validators } from "@angular/forms";
import { PredictionService } from "../../services/prediction.service";
import { FixtureService } from "../../services/fixture.service";
import { catchError, firstValueFrom, forkJoin, switchMap, of, Subscription, timer } from "rxjs";
import { HeadToHead } from "../../models/head-to-head.model";
import { ToastService } from "../../services/toast.service";

@Component({
  selector: "app-predictions",
  templateUrl: "./predictions.component.html",
  styleUrls: ["./predictions.component.scss"],
})
export class PredictionsComponent implements OnInit, OnDestroy {
  gameweek = 1;
  gameweeks = Array.from({ length: 38 }, (_, i) => i + 1);
  fixtures: any[] = [];
  predictions: any[] = [];
  readonly trophyNames = trophyNames;
  awards: WeeklyAward[] = [];
  progress: TrophyProgress | null = null;
  predictionsForm: FormGroup;
  loading = false;
  saving = false;
  pendingScore: HTMLInputElement | null = null;

  beginScoreEdit(target: EventTarget | null) {
    // Let iOS open its keypad without a programmatic selection or selection handles.
    this.pendingScore = target instanceof HTMLInputElement && target.type === "number" &&
      !target.readOnly && target.value ? target : null;
  }

  replaceScore(event: Event) {
    const field = this.pendingScore;
    this.pendingScore = null;
    if (!field || event.target !== field || field.readOnly || !event.cancelable) return;
    let value = "";
    if (event instanceof InputEvent) {
      if (event.isComposing) return;
      if (event.inputType === "insertText" && event.data && /^\d+$/.test(event.data)) value = event.data;
      else if (event.inputType !== "deleteContentBackward") return;
    } else if (!(event instanceof KeyboardEvent && event.key === "Backspace")) return;
    event.preventDefault();
    field.value = value;
    field.dispatchEvent(new Event("input", { bubbles: true }));
  }

  keypadOpen = false;
  keypadInset = 0;
  keypadTop = 0;
  // Keep the save target still between input blur and the keyboard closing.
  private readonly updateKeypad = () => {
    const viewport = window.visualViewport;
    const editing = document.activeElement?.matches('.matchup input');
    this.keypadOpen = !!viewport && viewport.scale === 1 &&
      window.innerHeight - viewport.height > 140 && (this.keypadOpen || !!editing);
    this.keypadInset = viewport && this.keypadOpen
      ? Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop) : 0;
    this.keypadTop = viewport?.offsetTop ?? 0;
  };
  loadError = "";
  selectedDoubleIndex = -1;
  private initialGameweekSubscription?: Subscription;
  private gameweekLoadSubscription?: Subscription;
  doubleLocked = false;
  private clock?: Subscription;
  private refund?: Subscription;
  readonly failedFixtures = new Set<number>();
  countdown = "";
  private now = Date.now();

  private activeWeek?: number;
  readonly sharePicks = new EventEmitter<number>();
  readonly weekReady = new EventEmitter<{ activeWeek?: number; published: boolean }>();
  readonly names = specialNames;
  readonly info = specialInfo;
  entries: SpecialEntry[] = [];
  targeting: Special | null = null;
  twinDraft: number[] = [];
  private stopEffect?: () => void;

  get active(): SpecialEntry | null {
    const targets = this.fixtures.flatMap((f, i) => {
      const special: Special | null = this.predictionsArray.at(i)?.value.special;
      return special ? [{ special, fixtureId: f.id, label: f.homeTeam?.name + ' v ' + f.awayTeam?.name,
        locked: !f.bonusDeferred && this.isFixtureDisabled(f) }] : [];
    });
    return targets.length ? {special: targets[0].special, gameweek: this.gameweek, targets} : null;
  }

  specialLabel(id: Special) { return specialNames[id]; }

  get heldTwin() {
    return this.fixtures.some((f, i) => f.bonusDeferred && this.predictionsArray.at(i)?.value.special === 'twin_double');
  }

  get allocationDirty() {
    return this.fixtures.some((f, i) => {
      const v = this.predictionsArray.at(i)?.value;
      const saved = this.savedPick(f.id);
      return v?.special !== saved.special || (v.special && this.hasPredictionChanged(i));
    });
  }

  get multiplierActive() {
    const id = this.active?.special;
    return id === 'triple' || id === 'twin_double';
  }

  get boostTarget() {
    return this.targeting === 'bonus_boost' ? this.targeting : null;
  }

  boostFor(index: number) {
    const id = this.predictionsArray.at(index).value.special;
    return this.boostTarget && !this.isFixtureDisabled(this.fixtures[index]) ? this.boostTarget :
      id === 'bonus_boost' ? id : null;
  }

  private animate(id: Special, card?: HTMLElement) {
    this.stopEffect?.();
    const run = () => {
      const frame = requestAnimationFrame(() => this.stopEffect = playSpecial(id, card));
      this.stopEffect = () => cancelAnimationFrame(frame);
    };
    if (this.zone) this.zone.runOutsideAngular(run);
    else run();
  }

  cancelTarget() {
    this.stopEffect?.();
    this.targeting = null;
    this.twinDraft = [];
  }

  activate(id: Special) {
    const locked = this.active?.targets.filter(t => t.locked) ?? [];
    const twin = id === 'twin_double';
    if (this.saving || (locked.length && !(twin && this.active?.special === id && locked.length === 1))
        || (this.doubleLocked && !locked.length && (twin || id === 'triple'))) return;
    const open = this.fixtures.filter(f => !this.isFixtureDisabled(f));
    if (open.length < (twin ? 2 - locked.length : 1)) {
      this.toast.error(twin ? 'Twin Double needs two available matches.' : 'No matches left to choose.');
      return;
    }
    if ((id === 'bonus_boost') && !open.some(f => f.bonusMenu)) {
      this.toast.error('Choose this special when bonuses are available.');
      return;
    }
    this.targeting = id;
    this.twinDraft = locked.map(t => this.fixtures.findIndex(f => f.id === t.fixtureId));
    this.animate(id);
  }

  removeSpecial() {
    if (this.active?.targets.some(t => t.locked)) return;
    this.cancelTarget();
    this.clearAllocation(false);
  }

  private clearAllocation(replaceDouble: boolean) {
    // Keep one ordinary double when downgrading a multiplier.
    let taken = this.doubleLocked;
    this.predictionsArray.controls.forEach((group, i) => {
      const f = this.fixtures[i];
      if (!f.bonusDeferred && this.isFixtureDisabled(f)) return;
      const isDouble = group.value.isDouble && !taken && !replaceDouble;
      taken ||= isDouble;
      group.patchValue({ special: null, backupHome: null, backupAway: null, isDouble });
    });
    this.selectedDoubleIndex = this.predictionsArray.controls.findIndex(g => g.value.isDouble);
  }

  private swapGroups: Set<number>[] = [];

  get bonusBudget() {
    const slots: BonusSlot[] = [];
    let used = 0;
    this.fixtures.forEach((fixture, i) => {
      const row = this.predictionsArray.at(i)?.value;
      if (!row || fixture.bonusDeferred) return;
      const tiers = [row.bonusPick, row.secondBonusPick].filter(Boolean);
      used += tiers.length;
      const keepOne = row.special === 'bonus_boost' && !this.boostTarget;
      if (this.isFixtureDisabled(fixture) || (keepOne && tiers.length === 1)) return;
      for (const tier of tiers) {
        const choice = fixture.bonusMenu?.choices.find((c: BonusSlot['choice']) => c.points === tier);
        if (choice) slots.push({fixture, choice, keepOne});
      }
    });
    return {used, slots};
  }

  applyBonuses(i: number, card: HTMLElement, edit: BonusEdit) {
    if (this.isFixtureDisabled(this.fixtures[i]) || this.saving) return;
    const {slots} = this.bonusBudget;
    if (edit.removed.some(r => !slots.some(s =>
      s.fixture.id === r.fixture.id && s.choice.points === r.choice.points))) {
      this.toast.error('A pick has locked. Review your bonuses.');
      return;
    }
    const group = new Set([i]);
    for (const slot of edit.removed) {
      const index = this.fixtures.findIndex(f => f.id === slot.fixture.id);
      group.add(index);
      const source = this.predictionsArray.at(index);
      const v = source.value;
      source.patchValue({bonusPick: v.bonusPick === slot.choice.points ? v.secondBonusPick : v.bonusPick,
        secondBonusPick: null});
    }
    if (group.size > 1) {
      this.swapGroups = this.swapGroups.filter(other => {
        if (![...other].some(index => group.has(index))) return true;
        other.forEach(index => group.add(index));
        return false;
      });
      this.swapGroups.push(group);
    }
    this.selectTarget(i, card, edit);
  }

  selectTarget(i: number, card: HTMLElement, bonus?: {pick: number | null; secondPick: number | null}) {
    const id = this.targeting;
    if (this.isFixtureDisabled(this.fixtures[i]) || this.saving) return;
    const group = this.predictionsArray.at(i);
    if (!id || (bonus && !this.boostTarget)) {
      if (bonus) group.patchValue({bonusPick: bonus.pick, secondBonusPick: bonus.secondPick});
      return;
    }
    if (this.boostTarget && !bonus) return;
    const twin = id === 'twin_double';
    if (twin && this.twinDraft.includes(i)) {
      this.twinDraft = this.twinDraft.filter(n => n !== i);
      return;
    }
    if (twin && !this.twinDraft.length) {
      this.twinDraft = [i];
      this.animate(id, card);
      return;
    }
    const multiplier = twin || id === 'triple';
    this.clearAllocation(multiplier);
    for (const n of [...this.twinDraft, i]) {
      this.predictionsArray.at(n).patchValue({special: id, ...(multiplier ? {isDouble: true} : {})});
    }
    if (bonus) group.patchValue({bonusPick: bonus.pick, secondBonusPick: bonus.secondPick});
    this.cancelTarget();
    this.animate(id, card);
  }

  backupMissing(i: number) {
    const v = this.predictionsArray.at(i).value;
    return v.special === 'second_chance' && (v.backupHome == null || v.backupAway == null ||
      (v.backupHome === v.homeScore && v.backupAway === v.awayScore));
  }

  get incompleteAllocation() {
    return this.fixtures.some((f, i) => {
      const v = this.predictionsArray.at(i).value;
      return !this.isFixtureDisabled(f) && (v.special || this.savedPick(f.id).special ||
        this.gameweek >= 19 && (v.bonusPick || this.savedPick(f.id).bonusPick)) &&
        this.hasPredictionChanged(i) && !this.canSave(i);
    });
  }



  /** Previous meetings by fixture id, loaded once per gameweek. */
  headToHead = new Map<number, HeadToHead>();
  openHeadToHead: HeadToHead | null = null;

  constructor(
    private activity: ActivityService,
    private toast: ToastService,
    private fb: FormBuilder,
    private predictionService: PredictionService,
    private fixtureService: FixtureService,
    private zone?: NgZone
  ) {
    this.predictionsForm = this.fb.group({
      predictions: this.fb.array([]),
    });
  }

  ngOnInit(): void {
    window.visualViewport?.addEventListener('resize', this.updateKeypad);
    window.visualViewport?.addEventListener('scroll', this.updateKeypad);
    this.clock = timer(0, 1000).subscribe(() => this.refreshKickoff());
    this.initialGameweekSubscription = this.fixtureService
      .getClosestActiveGameweek()
      .subscribe({
        next: (r) => {
          if (r?.success && r.data?.gameweek)
            this.activeWeek = this.gameweek = Number(r.data.gameweek);
          this.loadFixturesAndPredictions();
        },
        error: () => this.loadFixturesAndPredictions(),
      });
  }

  ngOnDestroy(): void {
    window.visualViewport?.removeEventListener('resize', this.updateKeypad);
    window.visualViewport?.removeEventListener('scroll', this.updateKeypad);
    this.clock?.unsubscribe();
    this.initialGameweekSubscription?.unsubscribe();
    this.cancelTarget();
    this.refund?.unsubscribe();
    this.refund = undefined;
    this.gameweekLoadSubscription?.unsubscribe();
  }

  get predictionsArray(): FormArray {
    return this.predictionsForm.get("predictions") as FormArray;
  }

  onGameweekChange(gameweek?: number): void {
    // A manual choice wins over the initial closest-gameweek lookup, even if
    // that slower request finishes afterwards.
    this.initialGameweekSubscription?.unsubscribe();
    if (gameweek) this.gameweek = gameweek;
    this.failedFixtures.clear();
    this.loadFixturesAndPredictions();
  }

  loadFixturesAndPredictions(): void {
    // Cancel the previous gameweek's HTTP requests so late responses cannot
    // replace the currently selected gameweek's fixtures or predictions.
    this.cancelTarget();
    this.refund?.unsubscribe();
    this.refund = undefined;
    this.gameweekLoadSubscription?.unsubscribe();

    const requestedGameweek = this.gameweek;
    this.loading = true;
    this.fixtures = [];
    this.predictions = [];
    this.awards = [];
    this.progress = null;
    this.countdown = "";
    this.loadError = "";
    this.headToHead.clear();
    this.openHeadToHead = null;

    // These requests are independent. Running them together removes one full
    // backend round trip from the page's critical loading path.
    this.entries = [];
    const inventory = requestedGameweek >= 19 ? this.predictionService.getSpecials() : of({data: []});
    this.gameweekLoadSubscription = forkJoin({
      fixtures: this.fixtureService.getFixturesByGameweek(requestedGameweek),
      predictions: inventory.pipe(switchMap(response => {
        this.entries = response.data.filter((entry: SpecialEntry) => entry.gameweek !== requestedGameweek);
        return this.predictionService.getUserPredictionsByGameweek(requestedGameweek);
      })),
      // H2H is optional UI context, so its failure must not fail the page.
      headToHead: this.fixtureService
        .getHeadToHeadByGameweek(requestedGameweek)
        .pipe(catchError(() => of({ success: false, data: [] }))),
    }).subscribe({
      next: ({ fixtures, predictions, headToHead }: any) => {
        if (this.gameweek !== requestedGameweek) return;

        this.loading = false;
        if (!fixtures?.success || !predictions?.success) {
          this.loadError = "Couldn’t load predictions.";
          return;
        }

        this.fixtures = fixtures.data;
        this.predictions = predictions.data;
        this.awards = predictions.awards ?? [];
        this.progress = predictions.progress ?? null;

        if (headToHead?.success) {
          (headToHead.data as HeadToHead[]).forEach((entry) => {
            entry.dots = [...entry.meetings].reverse();
            this.headToHead.set(entry.fixtureId, entry);
          });
        }

        this.buildPredictionsForm();
        this.refreshKickoff();
        if (this.fixtures.length) this.weekReady.emit({
          activeWeek: this.activeWeek,
          published: this.fixtures.some(f => !!f.bonusMenu),
        });
      },
      error: (err) => {
        if (this.gameweek !== requestedGameweek) return;
        this.loading = false;
        this.loadError = "Couldn’t load predictions.";
        console.error("Error loading gameweek:", err);
      },
    });
  }

  /** Only shown while a fixture is still open for predictions. */
  headToHeadFor(fixture: any): HeadToHead | undefined {
    if (this.isFixtureDisabled(fixture)) return undefined;
    return this.headToHead.get(fixture.id);
  }

  openH2H(fixture: any, event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    this.openHeadToHead = this.headToHeadFor(fixture) ?? null;
    if (this.openHeadToHead) void this.activity.report("predictions.history_opened", this.gameweek, fixture.id);
  }

  closeH2H(): void {
    this.openHeadToHead = null;
  }

  /** The fixture the open modal belongs to, so it can label the two clubs. */
  get openH2HFixture(): any | undefined {
    if (!this.openHeadToHead) return undefined;
    return this.fixtures.find(
      (fixture) => fixture.id === this.openHeadToHead?.fixtureId
    );
  }

  h2hSummaryLabel(entry: HeadToHead): string {
    return (
      `Previous meetings: ` +
      `${entry.homeWins}W ${entry.draws}D ${entry.awayWins}L`
    );
  }

  private savedPick(fixtureId: number) {
    const pick = this.predictions.find(p => p.fixtureId === fixtureId);
    return {
      homeScore: pick?.predictedHomeScore ?? pick?.predicted_home_score ?? pick?.homeScore ?? null,
      awayScore: pick?.predictedAwayScore ?? pick?.predicted_away_score ?? pick?.awayScore ?? null,
      isDouble: !!(pick?.isDouble ?? pick?.is_double),
      predictionId: pick?.id ?? null,
      bonusPick: pick?.bonusPick ?? null,
      special: pick?.special ?? null,
      backupHome: pick?.backupHome ?? null,
      backupAway: pick?.backupAway ?? null,
      secondBonusPick: pick?.secondBonusPick ?? null,
      bonusPoints: pick?.bonusPoints ?? 0,
    };
  }

  buildPredictionsForm(): void {
    this.swapGroups = [];
    this.predictionsArray.clear();
    this.selectedDoubleIndex = -1;
    const validators = [Validators.min(0), Validators.max(20), Validators.pattern(/^\d+$/)];
    this.fixtures.forEach((fixture, index) => {
      const pick = this.savedPick(fixture.id);
      const selected = pick.isDouble && (this.selectedDoubleIndex === -1 || pick.special === "twin_double");
      if (selected) this.selectedDoubleIndex = index;
      this.predictionsArray.push(this.fb.group({
        fixtureId: [fixture.id, Validators.required],
        homeScore: [pick.homeScore, validators],
        awayScore: [pick.awayScore, validators],
        isDouble: [selected],
        predictionId: [pick.predictionId],
        special: [pick.special],
        backupHome: [pick.backupHome, validators],
        backupAway: [pick.backupAway, validators],
        secondBonusPick: [pick.secondBonusPick],
        bonusPick: [pick.bonusPick],
        bonusPoints: [pick.bonusPoints],
        bonusPublishedAt: [fixture.bonusMenu?.publishedAt],
      }));
    });
  }

  private refreshKickoff(): void {
    this.now = Date.now();
    const next = this.fixtures.find(fixture => !this.isFixtureDisabled(fixture));
    this.countdown = "";
    if (next) {
      const seconds = Math.ceil((Date.parse(next.matchDate) - this.now) / 1000);
      const minutes = Math.floor(seconds / 60);
      const hours = Math.floor(minutes / 60);
      if (hours >= 24) this.countdown = `${Math.floor(hours / 24)}d ${hours % 24}h`;
      else if (hours) this.countdown = `${hours}h ${minutes % 60}m`;
      else this.countdown = minutes ? `${minutes}m` : `${seconds}s`;
    }

    const lockedDouble = this.fixtures.findIndex(fixture => this.isDoubleLockedIn(fixture));
    this.doubleLocked = lockedDouble >= 0;
    if (this.targeting) {
      const locked = this.active?.targets.filter(t => t.locked) ?? [];
      const movingTwin = this.targeting === 'twin_double' && locked.length === 1 &&
        this.twinDraft.some(i => this.fixtures[i].id === locked[0].fixtureId);
      if (!next || (!movingTwin && (locked.length || (this.doubleLocked &&
          (this.targeting === 'triple' || this.targeting === 'twin_double'))))) this.cancelTarget();
    }
    const expired = this.fixtures.some((f, i) => {
      const v = this.predictionsArray.at(i).value;
      const saved = this.savedPick(f.id);
      return !f.bonusDeferred && this.isFixtureDisabled(f) &&
        (v.special !== saved.special || v.isDouble !== saved.isDouble);
    });
    if (expired || this.twinDraft.some(i => this.isFixtureDisabled(this.fixtures[i]) &&
        !this.savedPick(this.fixtures[i].id).special)) this.cancelTarget();
    // Restore both sides of any linked swaps when one fixture locks before save.
    const revert = new Set<number>();
    this.swapGroups = this.swapGroups.filter(group => {
      if (![...group].some(i => this.isFixtureDisabled(this.fixtures[i]))) return true;
      group.forEach(i => revert.add(i));
      return false;
    });
    if (revert.size) {
      this.toast.error('A match locked before saving. Linked bonus swaps were undone.');
    }
    // A draft must never be presented as the confirmed prediction after kickoff.
    this.fixtures.forEach((fixture, index) => {
      const group = this.predictionsArray.at(index);
      if (!fixture.bonusDeferred && this.isFixtureDisabled(fixture) && this.hasPredictionChanged(index)) {
        group.patchValue(this.savedPick(fixture.id));
        if (this.selectedDoubleIndex === index) this.selectedDoubleIndex = -1;
      }
      if (revert.has(index) || (expired && this.savedPick(fixture.id).special === 'bonus_boost')) {
        const {bonusPick, secondBonusPick} = this.savedPick(fixture.id);
        group.patchValue({bonusPick, secondBonusPick});
      }
      if (expired || (revert.size && (group.value.special === 'bonus_boost' ||
          this.savedPick(fixture.id).special === 'bonus_boost'))) {
        const {special, backupHome, backupAway, isDouble} = this.savedPick(fixture.id);
        group.patchValue({special, backupHome, backupAway, isDouble});
      }
    });
    // Reconcile a held slot when the last replacement closes with this screen open.
    if (!next && this.heldTwin && !this.loading && !this.saving && !this.refund) {
      this.refund = this.predictionService.getSpecials().subscribe({
        next: result => {
          if (!result.data.some((e: SpecialEntry) => e.gameweek === this.gameweek && e.special === 'twin_double')) {
            for (const p of this.predictions) {
              if (p.special !== 'twin_double') continue;
              p.special = null;
              p.isDouble = !this.fixtures.find(f => f.id === p.fixtureId)?.bonusDeferred;
            }
            this.buildPredictionsForm();
            this.toast.success('Twin Double returned. Your locked match keeps its 2×.');
          }
        },
        error: () => this.toast.error('Refresh to check your Twin Double refund.'),
      });
    }
    if (expired) this.selectedDoubleIndex = this.predictionsArray.controls.findIndex(g => g.value.isDouble);
  }

  private async refreshBonusMenus() {
    const week = this.gameweek;
    try {
      const result = await firstValueFrom(this.fixtureService.getFixturesByGameweek(week));
      if (this.gameweek !== week) return;
      const changed: string[] = [];
      const affected = new Set<number>();
      for (const next of result.data) {
        const index = this.fixtures.findIndex(f => f.id === next.id);
        if (index < 0) continue;
        const group = this.predictionsArray.at(index);
        if (group.value.bonusPublishedAt === next.bonusMenu?.publishedAt) continue;
        this.fixtures[index] = {...this.fixtures[index], bonusMenu:next.bonusMenu};
        affected.add(index);
        const boosted = group.value.special === 'bonus_boost';
        group.patchValue({bonusPublishedAt:next.bonusMenu?.publishedAt, bonusPick:null,
          secondBonusPick:null, ...(boosted ? {special:null} : {})});
        changed.push(next.homeTeam.name + ' v ' + next.awayTeam.name);
      }
      // A stale destination must not silently remove a linked source pick.
      this.swapGroups = this.swapGroups.filter(group => {
        if (![...group].some(index => affected.has(index))) return true;
        for (const index of group) {
          if (affected.has(index)) continue;
          const {bonusPick, secondBonusPick} = this.savedPick(this.fixtures[index].id);
          this.predictionsArray.at(index).patchValue({bonusPick, secondBonusPick});
        }
        return false;
      });
      this.toast.error('Bonuses changed. Review your picks and save again. ' + changed.join(', '));
    } catch {
      this.toast.error('Could not refresh bonuses. Retry when connected.');
    }
  }

  private canSave(index: number): boolean {
    const group = this.predictionsArray.at(index);
    return !this.isFixtureDisabled(this.fixtures[index]) && group.valid && !this.backupMissing(index) &&
      group.value.homeScore != null && group.value.awayScore != null &&
      this.hasPredictionChanged(index);
  }

  get changeCount(): number {
    return this.fixtures.filter((_, index) => this.canSave(index)).length;
  }

  startsDay(index: number): boolean {
    return index === 0 || new Date(this.fixtures[index].matchDate).toDateString() !==
      new Date(this.fixtures[index - 1].matchDate).toDateString();
  }

  hasPredictionChanged(index: number): boolean {
    const current = this.predictionsArray.at(index).value;
    const saved = this.savedPick(current.fixtureId);
    return saved.homeScore !== current.homeScore ||
      saved.awayScore !== current.awayScore ||
      saved.special !== current.special || saved.backupHome !== current.backupHome ||
      saved.backupAway !== current.backupAway || saved.secondBonusPick !== current.secondBonusPick ||
      saved.isDouble !== current.isDouble || saved.bonusPick !== current.bonusPick;
  }

  async saveAllPredictions(): Promise<void> {
    if (this.saving) return;
    this.refreshKickoff();
    const changes = this.predictionsArray.controls.filter((_, i) => this.canSave(i));
    if (!changes.length || this.targeting || this.incompleteAllocation) return;

    this.saving = true;
    this.failedFixtures.clear();
    try {
      if (this.gameweek >= 19) {
        try {
          const result = await firstValueFrom(this.predictionService.saveWeek(this.gameweek, changes.map(g => {
            const old = this.savedPick(g.value.fixtureId);
            return {...g.value, expectedPicks: [old.bonusPick, old.secondBonusPick].filter(Boolean)};
          })));
          if (!result.success) throw new Error();
          this.swapGroups = [];
          // Adopt concurrent updates to untouched fixtures without losing partial score drafts.
          const untouched = this.fixtures.map((_, i) => !this.hasPredictionChanged(i));
          this.predictions = result.data;
          this.predictionsArray.controls.forEach((group, i) => {
            if (untouched[i] || changes.includes(group) || this.isFixtureDisabled(this.fixtures[i])) {
              group.patchValue(this.savedPick(group.value.fixtureId));
            }
          });
          this.refreshKickoff();
          this.toast.success("Predictions saved");
        } catch (error: any) {
          if (error.error?.code === 'stale_bonus_menu') {
            await this.refreshBonusMenus();
            return;
          }
          this.toast.error(error.status === 0
            ? "Can’t reach the server. Keep this page open and retry when connected."
            : error.error?.message || "Couldn’t save your picks. Try again.");
        }
        return;
      }
      const tasks = changes.map(async group => {
        const { fixtureId, predictionId, homeScore, awayScore, isDouble, bonusPick, bonusPublishedAt } = group.value;
        const bonus = bonusPick === this.savedPick(fixtureId).bonusPick ? {} : { bonusPick, bonusPublishedAt };
        const request = predictionId
          ? this.predictionService.updatePrediction(predictionId, homeScore, awayScore, isDouble, bonus)
          : this.predictionService.createPrediction({ fixtureId, homeScore, awayScore, isDouble, ...bonus });
        const response = await firstValueFrom(request);
        if (!response.success || !response.data?.id) throw new Error("Save failed");
        return response.data;
      });

      // Only replace confirmed scores. Reloading the entire form discards other drafts.
      const results = await Promise.allSettled(tasks);
      results.forEach((result, index) => {
        const group = changes[index];
        const id = group.value.fixtureId;
        if (result.status === "rejected") {
          this.failedFixtures.add(id);
          return;
        }
        const saved = result.value;
        if (saved.isDouble) {
          this.predictions.forEach(pick => {
            pick.isDouble = false;
            pick.is_double = false;
          });
        }
        this.predictions = this.predictions.filter(pick => pick.fixtureId !== id);
        this.predictions.push(saved);
        group.patchValue(this.savedPick(id));
      });
      this.refreshKickoff();
      if (this.failedFixtures.size) {
        this.toast.error("Couldn’t save all picks. Check the marked matches.");
      } else {
        this.toast.success("Predictions saved");
      }
    } finally {
      this.saving = false;
    }
  }

  onDoubleChange(index: number): void {
    const group = this.predictionsArray.at(index);
    if (!group) return;

    const current = !!group.get("isDouble")?.value;
    if (current) {
      if (
        this.selectedDoubleIndex !== -1 &&
        this.selectedDoubleIndex !== index
      ) {
        this.predictionsArray
          .at(this.selectedDoubleIndex)
          ?.get("isDouble")
          ?.setValue(false);
      }
      this.selectedDoubleIndex = index;
    } else {
      this.selectedDoubleIndex = -1;
    }
  }

  isFixtureDisabled(fixture: any): boolean {
    return !!fixture.bonusDeferred || fixture.status !== "upcoming" ||
      this.now >= Date.parse(fixture.matchDate) || this.now >= Date.parse(fixture.deadline);
  }

  hasSubmittedPrediction(fixture: any): boolean {
    const saved = this.savedPick(fixture.id);
    return saved.homeScore !== null && saved.awayScore !== null;
  }

  // Double was applied and the fixture can no longer be edited.
  isDoubleLockedIn(fixture: any): boolean {
    return (
      !fixture.bonusDeferred && this.isFixtureDisabled(fixture) && this.savedPick(fixture.id).isDouble
    );
  }

  // Deadline has passed (live/finished) and no prediction was ever submitted.
  isMissedPrediction(fixture: any): boolean {
    return (
      this.isFixtureDisabled(fixture) && !this.hasSubmittedPrediction(fixture)
    );
  }

  getPredictionPoints(fixture: any): number {
    const prediction = this.predictions.find((p) => p.fixtureId === fixture.id);
    return prediction?.points || 0;
  }

  get trophyPoints(): number {
    return this.gameweek < 19 ? 0 : this.awards.reduce((sum, award) => sum + award.points, 0);
  }

  getGameweekTotalPoints(): number {
    return this.fixtures.reduce((sum, fixture) => sum +
      (fixture.status === 'finished' && !fixture.bonusDeferred ? this.getPredictionPoints(fixture) : 0), this.trophyPoints);
  }

  trackByFixtureId(index: number, fixture: any): number {
    return fixture.id;
  }
}

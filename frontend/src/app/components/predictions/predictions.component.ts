import { ActivityService } from "../../services/activity.service";
import { Component, OnInit, OnDestroy } from "@angular/core";
import { FormBuilder, FormGroup, FormArray, Validators } from "@angular/forms";
import { PredictionService } from "../../services/prediction.service";
import { FixtureService } from "../../services/fixture.service";
import { catchError, firstValueFrom, forkJoin, of, Subscription, timer } from "rxjs";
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
  predictionsForm: FormGroup;
  loading = false;
  saving = false;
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
  readonly failedFixtures = new Set<number>();
  countdown = "";
  private now = Date.now();

  showRules = false;

  /** Previous meetings by fixture id, loaded once per gameweek. */
  headToHead = new Map<number, HeadToHead>();
  openHeadToHead: HeadToHead | null = null;

  constructor(
    private activity: ActivityService,
    private toast: ToastService,
    private fb: FormBuilder,
    private predictionService: PredictionService,
    private fixtureService: FixtureService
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
            this.gameweek = Number(r.data.gameweek);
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
    this.gameweekLoadSubscription?.unsubscribe();

    const requestedGameweek = this.gameweek;
    this.loading = true;
    this.fixtures = [];
    this.predictions = [];
    this.countdown = "";
    this.loadError = "";
    this.headToHead.clear();
    this.openHeadToHead = null;

    // These requests are independent. Running them together removes one full
    // backend round trip from the page's critical loading path.
    this.gameweekLoadSubscription = forkJoin({
      fixtures: this.fixtureService.getFixturesByGameweek(requestedGameweek),
      predictions:
        this.predictionService.getUserPredictionsByGameweek(requestedGameweek),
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

        if (headToHead?.success) {
          (headToHead.data as HeadToHead[]).forEach((entry) => {
            entry.dots = [...entry.meetings].reverse();
            this.headToHead.set(entry.fixtureId, entry);
          });
        }

        this.buildPredictionsForm();
        this.refreshKickoff();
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

  toggleRules(): void {
    this.showRules = !this.showRules;
    if (this.showRules) void this.activity.report("predictions.rules_opened", this.gameweek);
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
    };
  }

  buildPredictionsForm(): void {
    this.predictionsArray.clear();
    this.selectedDoubleIndex = -1;
    const validators = [Validators.min(0), Validators.max(20), Validators.pattern(/^\d+$/)];
    this.fixtures.forEach((fixture, index) => {
      const pick = this.savedPick(fixture.id);
      const selected = pick.isDouble && this.selectedDoubleIndex === -1;
      if (selected) this.selectedDoubleIndex = index;
      this.predictionsArray.push(this.fb.group({
        fixtureId: [fixture.id, Validators.required],
        homeScore: [pick.homeScore, validators],
        awayScore: [pick.awayScore, validators],
        isDouble: [selected],
        predictionId: [pick.predictionId],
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
    // A draft must never be presented as the confirmed prediction after kickoff.
    this.fixtures.forEach((fixture, index) => {
      const group = this.predictionsArray.at(index);
      if (this.isFixtureDisabled(fixture) && this.hasPredictionChanged(index)) {
        group.patchValue(this.savedPick(fixture.id));
        if (this.selectedDoubleIndex === index) this.selectedDoubleIndex = -1;
      }
      if (this.doubleLocked && group.value.isDouble !== (index === lockedDouble)) {
        group.patchValue({ isDouble: index === lockedDouble });
      }
    });
    if (this.doubleLocked) this.selectedDoubleIndex = lockedDouble;
  }

  private canSave(index: number): boolean {
    const group = this.predictionsArray.at(index);
    return !this.isFixtureDisabled(this.fixtures[index]) && group.valid &&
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
      saved.isDouble !== current.isDouble;
  }

  async saveAllPredictions(): Promise<void> {
    if (this.saving) return;
    this.refreshKickoff();
    const changes = this.predictionsArray.controls.filter((_, i) => this.canSave(i));
    if (!changes.length) return;

    this.saving = true;
    this.failedFixtures.clear();
    try {
      const tasks = changes.map(async group => {
        const { fixtureId, predictionId, homeScore, awayScore, isDouble } = group.value;
        const request = predictionId
          ? this.predictionService.updatePrediction(predictionId, homeScore, awayScore, isDouble)
          : this.predictionService.createPrediction({ fixtureId, homeScore, awayScore, isDouble });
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
    return this.now >= Date.parse(fixture.matchDate) || fixture.status !== "upcoming";
  }

  hasSubmittedPrediction(fixture: any): boolean {
    const saved = this.savedPick(fixture.id);
    return saved.homeScore !== null && saved.awayScore !== null;
  }

  // Double was applied and the fixture can no longer be edited.
  isDoubleLockedIn(fixture: any): boolean {
    return (
      this.isFixtureDisabled(fixture) && this.savedPick(fixture.id).isDouble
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

  getGameweekTotalPoints(): number {
    return this.predictions.reduce((total, prediction) => {
      return total + (prediction.points || 0);
    }, 0);
  }

  trackByFixtureId(index: number, fixture: any): number {
    return fixture.id;
  }
}

import { Component, Input, OnInit, OnDestroy, Output, EventEmitter, OnChanges, SimpleChanges, HostListener } from '@angular/core';
import { PredictionService } from '../../services/prediction.service';
import { Subscription } from 'rxjs';
import { Fixture } from '../../models/fixture.model';

interface User {
  id: number;
  username: string;
}

interface PickScore {
  fixtureId: number;
  predictedHomeScore: number;
  predictedAwayScore: number;
  points: number;
  isDouble: boolean;
}

interface UserPredictionData {
  user: User;
  gameweek: number;
  fixtures: (Fixture & { competitionCode?: string })[];
  predictions: PickScore[];
  viewerPredictions: PickScore[];
  viewerPoints: number;
  revealedFixtureIds: number[];
  totalPoints: number;
}

@Component({
  selector: 'app-user-predictions-modal',
  templateUrl: './user-predictions-modal.component.html',
  styleUrls: ['./user-predictions-modal.component.scss']
})
export class UserPredictionsModalComponent implements OnInit, OnDestroy, OnChanges {
  @Input() isOpen = false;
  @Input() currentGameweek = 1;
  @Input() selectedUser: Pick<User, "id" | "username"> | null = null;

  @Output() isOpenChange = new EventEmitter<boolean>();
  @Output() closed = new EventEmitter<void>();
  // Back-compat for parent listening to (close)
  @Output() close = new EventEmitter<void>();

  gameweeks = Array.from({length: 38}, (_, i) => i + 1);
  selectedGameweek = 1;
  userPredictionData: UserPredictionData | null = null;
  loading = false;
  error = '';
  private request?: Subscription;
  comparing = false;

  constructor(private predictionService: PredictionService) {}

  ngOnInit(): void {
    this.selectedGameweek = this.currentGameweek;

  }

  ngOnDestroy(): void {
    this.request?.unsubscribe();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (!this.isOpen || !this.selectedUser) {
      this.request?.unsubscribe();
      this.comparing = false;
      return;
    }
    if (changes['isOpen'] || changes['currentGameweek'] || changes['selectedUser']) {
      this.selectedGameweek = this.currentGameweek;
      this.loadUserPredictions();
    }
  }

  onGameweekChange(gameweek: number): void {
    this.selectedGameweek = gameweek;
    if (this.selectedUser) {
      this.loadUserPredictions();
    } else {
      // No user selected: clear displayed data for the new gameweek
      this.userPredictionData = null;
      this.error = '';
      this.loading = false;
    }
  }

  loadUserPredictions(): void {
    if (!this.selectedUser) return;

    this.loading = true;
    this.error = '';
    this.userPredictionData = null;

    this.request?.unsubscribe();
    this.request = this.predictionService.getOtherUserPredictions(this.selectedUser.id, this.selectedGameweek)
      .subscribe({
        next: (response) => {
          this.loading = false;
          if (response.success) {
            this.userPredictionData = response.data;
          } else {
            this.error = 'Failed to load predictions';
          }
        },
        error: (error) => {
          this.loading = false;
          this.error = 'Error loading predictions';
          console.error('Error loading user predictions:', error);
        }
      });


  }

  rivalPick(id: number) {
    return this.userPredictionData?.predictions.find(p => p.fixtureId === id);
  }

  myPick(id: number) {
    return this.userPredictionData?.viewerPredictions?.find(p => p.fixtureId === id);
  }

  revealed(fixture: Fixture) {
    return this.userPredictionData?.revealedFixtureIds?.includes(fixture.id)
      ?? (fixture.status !== 'upcoming' || Date.parse(String(fixture.matchDate)) <= Date.now());
  }

  closeModal(): void {
    // Emit to parent to drive the open/close state (always emit false so parent resets)
    this.isOpenChange.emit(false);
    // Also update local Input to ensure view closes even if parent doesn't bind
    this.isOpen = false;
    this.closed.emit();
    this.close.emit();
    // Local cleanup
    this.userPredictionData = null;
    this.error = '';
  }

  // UX: Allow Escape key to close when open
  @HostListener('document:keydown.escape', ['$event'])
  onEscape(event: KeyboardEvent): void {
    if (this.isOpen) {
      event.preventDefault();
      this.closeModal();
    }
  }

  // Public method to retry after error
  retryLoad(): void {
    this.loadUserPredictions();
  }

}

import { Component, DestroyRef, Input, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { PredictionService } from '../../services/prediction.service';
import { AuthService } from '../../services/auth.service';
import { FixtureService } from '../../services/fixture.service';
import { LeagueDetails } from '../../models/league.model';
import { GameweekBoard, Standing } from '../../models/standings.model';

@Component({
  selector: 'app-leaderboard',
  templateUrl: './leaderboard.component.html',
  styleUrls: ['./leaderboard.component.scss']
})
export class LeaderboardComponent implements OnInit {
  @Input() league?: LeagueDetails;
  private readonly destroyRef = inject(DestroyRef);
  private readonly predictions = inject(PredictionService);
  private readonly fixtures = inject(FixtureService);
  readonly viewerId = inject(AuthService).getCurrentUser()?.id;
  overall: Standing[] = [];
  weeks: GameweekBoard[] = [];
  selectedWeek?: GameweekBoard;
  weekly = false;
  loading = false;
  error = '';
  selectedUser: { id: number; username: string } | null = null;
  private closestWeek?: number;
  modalWeek = 1;

  ngOnInit(): void {
    this.fixtures.getClosestGameweek().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: response => this.closestWeek = Number(response.data?.gameweek) || undefined,
      error: () => { /* Fall back to the most recent scored week. */ }
    });
    if (this.league) {
      this.setBoards(this.league.members, this.league.gameweeks);
      return;
    }
    this.loading = true;
    this.predictions.getLeaderboard().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: response => {
        this.loading = false;
        if (response.success) this.setBoards(response.data, response.gameweeks);
        else this.error = 'Couldn’t load standings.';
      },
      error: () => {
        this.loading = false;
        this.error = 'Couldn’t load standings.';
      }
    });
  }

  private setBoards(overall: Standing[], weeks: GameweekBoard[] = []) {
    this.overall = overall;
    this.weeks = weeks;
    this.selectedWeek = weeks[0];
  }

  get rows(): Standing[] {
    return this.weekly ? this.selectedWeek?.rows ?? [] : this.overall;
  }

  get mine() {
    return this.rows.find(row => row.userId === this.viewerId);
  }

  openPlayer(row: Standing) {
    if (row.userId === this.viewerId) return;
    this.modalWeek = (this.weekly ? this.selectedWeek?.gameweek : this.closestWeek)
      ?? this.weeks[0]?.gameweek ?? 1;
    this.selectedUser = { id: row.userId, username: row.username };
  }
}

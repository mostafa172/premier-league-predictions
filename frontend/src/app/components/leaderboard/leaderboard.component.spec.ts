import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { of } from 'rxjs';
import { AuthService } from '../../services/auth.service';
import { FixtureService } from '../../services/fixture.service';
import { PredictionService } from '../../services/prediction.service';
import { UserPredictionsModalComponent } from '../user-predictions-modal/user-predictions-modal.component';
import { LeaderboardComponent } from './leaderboard.component';

describe('Standings', () => {
  const me = { userId: 1, username: 'Alex', rank: 1, totalPoints: 30, movement: 1 };
  const rival = { userId: 2, username: 'Lee', rank: 2, totalPoints: 28, movement: -1 };
  const weeks = [
    { gameweek: 7, rows: [me] },
    { gameweek: 5, rows: [{ ...rival, rank: 1, totalPoints: 10 }, { ...me, rank: 2, totalPoints: 4 }] }
  ];
  let fixture: ComponentFixture<LeaderboardComponent>;
  let predictions: jasmine.Spy;
  let root: HTMLElement;
  beforeEach(() => {
    predictions = jasmine.createSpy().and.returnValue(of({ success: true, data: { fixtures: [], predictions: [] } }));
    TestBed.configureTestingModule({
      imports: [FormsModule],
      declarations: [LeaderboardComponent, UserPredictionsModalComponent],
      providers: [
        { provide: AuthService, useValue: { getCurrentUser: () => ({ id: me.userId }) } },
        { provide: FixtureService, useValue: { getClosestGameweek: () => of({ data: { gameweek: 8 } }) } },
        { provide: PredictionService, useValue: {
          getLeaderboard: () => of({ success: true, data: [me, rival], gameweeks: weeks }),
          getOtherUserPredictions: predictions
        } }
      ]
    });
    fixture = TestBed.createComponent(LeaderboardComponent);
    root = fixture.nativeElement;
    fixture.detectChanges();
  });

  it('shows direction only for overall ranks and opens the selected week', async () => {
    expect(root.querySelectorAll('.movement').length).toBe(2);
    expect(root.querySelector('.down')?.textContent).toContain('Down');
    root.querySelectorAll('button')[1].click();
    fixture.detectChanges();
    await fixture.whenStable();
    const picker = root.querySelector('select')!;
    picker.selectedIndex = 1;
    picker.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(root.querySelector('.movement')).toBeNull();
    expect(root.querySelector('.week-points')?.textContent).toContain('#2');
    expect(root.querySelector('.mine .points')?.textContent).toContain('4 pts');
    root.querySelector<HTMLButtonElement>('.rank-row')!.click();
    fixture.detectChanges();
    expect(predictions).toHaveBeenCalledWith(2, 5);
  });

  it('handles an empty weekly table without offering an invalid week', () => {
    fixture.componentInstance.weekly = true;
    fixture.componentInstance.selectedWeek = undefined;
    fixture.detectChanges();
    expect(root.querySelector('.summary select')).toBeNull();
    expect(root.textContent).toContain('No gameweek points yet.');
  });
});

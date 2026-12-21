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
    expect(root.textContent).toContain('Rank changes since Gameweek 5');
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

  it('marks unchanged ranks but leaves missing previous ranks blank', () => {
    fixture.componentInstance.overall = [{ ...me, movement: 0 }, { ...rival, movement: null }];
    fixture.detectChanges();
    expect(root.querySelectorAll('.unchanged').length).toBe(1);
    expect(root.querySelector('.mine .unchanged')?.textContent).toContain('Rank unchanged');
  });

  it('shows my pick and keeps an unrevealed rival pick hidden in comparison', () => {
    predictions.and.returnValue(of({ success: true, data: {
      fixtures: [{ id: 42, homeTeam: {name:'Home'}, awayTeam: {name:'Away'}, status: 'upcoming' }],
      viewerPredictions: [{ fixtureId: 42, predictedHomeScore: 2, predictedAwayScore: 0, isDouble: true }],
      predictions: [], revealedFixtureIds: [], viewerPoints: 0, totalPoints: 0,
    }}));
    root.querySelector<HTMLButtonElement>('.rank-row:enabled')!.click();
    fixture.detectChanges();
    root.querySelector<HTMLButtonElement>('.compare')!.click();
    fixture.detectChanges();
    expect(root.querySelector('.pair .pick')?.textContent).toContain('2 – 0');
    expect(root.querySelector('.pair .pick .bonus')?.textContent).toContain('2×');
    expect(root.querySelector('.pair .pick:last-child')?.textContent).toContain('Hidden until kickoff');
  });

  it('aligns movement indicators and point labels across mixed score lengths', () => {
    fixture.componentInstance.overall = [
      { ...me, totalPoints: 245, movement: 0 },
      { ...rival, totalPoints: 61, movement: -1 },
      { ...rival, userId: 3, rank: 3, totalPoints: 7, movement: 2 }
    ];
    fixture.detectChanges();
    const table = root.querySelector<HTMLElement>('.standings')!;
    table.style.width = '374px';
    const centers = (selector: string) => Array.from(table.querySelectorAll(selector), el => {
      const rect = el.getBoundingClientRect();
      expect(rect.width).toBeGreaterThan(0);
      return rect.left + rect.width / 2;
    });
    for (const positions of [centers('.movement, .unchanged'), centers('.points small')]) {
      expect(positions.length).toBe(3);
      expect(Math.max(...positions) - Math.min(...positions)).toBeLessThan(1);
    }
  });

  it('handles an empty weekly table without offering an invalid week', () => {
    fixture.componentInstance.weekly = true;
    fixture.componentInstance.selectedWeek = undefined;
    fixture.detectChanges();
    expect(root.querySelector('.summary select')).toBeNull();
    expect(root.textContent).toContain('No gameweek points yet.');
  });
});

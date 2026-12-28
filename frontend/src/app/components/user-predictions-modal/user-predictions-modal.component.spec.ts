import { CommonModule } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { PredictionService } from '../../services/prediction.service';
import { UserPredictionsModalComponent } from './user-predictions-modal.component';

describe('Player comparison specials', () => {
  function render(week: number, visible: boolean, deferred = false, selector = '.pick') {
    TestBed.configureTestingModule({
      imports: [CommonModule, FormsModule],
      declarations: [UserPredictionsModalComponent],
      providers: [{provide: PredictionService, useValue: {}}],
    });
    const view = TestBed.createComponent(UserPredictionsModalComponent);
    const team = {name: 'Team', logoUrl: ''};
    const pick = {fixtureId: 1, predictedHomeScore: 2, predictedAwayScore: 1, isDouble: true, bonusPick: 3};
    Object.assign(view.componentInstance, {
      isOpen: true, currentGameweek: week, comparing: true,
      userPredictionData: {
        viewerPoints: 27, totalPoints: 26,
        viewerAwards: [{trophy: 'sharpshooter', points: 3}],
        awards: [{trophy: 'oracle', points: 2}],
        fixtures: [{id: 1, status: 'finished', homeTeam: team, awayTeam: team, bonusDeferred: deferred}],
        revealedFixtureIds: visible ? [1] : [],
        predictions: [{...pick, special: 'triple', points: 24, bonusPoints: 3}],
        viewerPredictions: [{...pick, special: 'bonus_boost', secondBonusPick: 2, points: 24, bonusPoints: 10}],
      },
    });
    view.detectChanges();
    return Array.from(view.nativeElement.querySelectorAll(selector) as NodeListOf<HTMLElement>,
      node => node.textContent!.replace(/\s+/g, ' '));
  }

  it('keeps trophy details in the correct columns and uses totals as returned', () => {
    const [mine, theirs] = render(19, true, false, '.totals > div');
    expect(mine).toContain('27 pts');
    expect(mine).toContain('Sharpshooter +3');
    expect(theirs).toContain('26 pts');
    expect(theirs).toContain('Oracle +2');
  });

  it('shows both multipliers and splits earned bonus points from the stored total', () => {
    const [mine, theirs] = render(19, true);
    expect(theirs).toContain('3×');
    expect(theirs).toContain('Triple');
    expect(theirs).toContain('21 match + 3 bonus');
    expect(mine).toContain('2×');
    expect(mine).toContain('Bonus Boost');
    expect(mine).toContain('14 match + 10 bonus');
  });

  for (const deferred of [true, false]) {
    it('keeps rival picks private for ' + (deferred ? 'deferred' : 'unrevealed') + ' fixtures', () => {
      const [, theirs] = render(19, deferred, deferred);
      expect(theirs).toContain('Hidden until kickoff');
      expect(theirs).not.toMatch(/Triple|3×|bonus|24 pts/);
    });
  }

  it('keeps the classic layout unchanged', () => {
    const [, theirs] = render(18, true);
    expect(theirs).toContain('2×');
    expect(theirs).not.toMatch(/Triple|3×|bonus/);
  });
});

import { TestBed } from '@angular/core/testing';
import { PointsCalculatorComponent } from './points-calculator.component';
import { Special } from '../special-inventory/special-inventory.component';

describe('Points calculator', () => {
  let calc: PointsCalculatorComponent;
  beforeEach(() => { calc = new PointsCalculatorComponent(); });

  it('credits individual teams from GW19 even when the outcome is wrong', () => {
    expect(calc.calculation.total).toBe(2);
    calc.pick = [3, 4];
    expect(calc.calculation.total).toBe(1);
    calc.gameweek = 18;
    expect(calc.calculation.total).toBe(0);
  });

  it('switches from classic 4/8 draw awards to 3/7 and keeps the weekly double', () => {
    for (const [week, partial, exact] of [[18, 4, 8], [19, 3, 7]]) {
      calc.gameweek = week;
      calc.ngOnChanges();
      calc.pick = [1, 1];
      calc.result = [0, 0];
      expect(calc.calculation.total).toBe(partial);
      calc.result = [1, 1];
      expect(calc.calculation.total).toBe(exact);
      calc.double = true;
      expect(calc.calculation.total).toBe(exact * 2);
    }
  });

  const presets: [Special, number][] = [
    ['triple', 21], ['twin_double', 14], ['sniper', 13],
    ['precision', 7], ['second_chance', 14], ['bonus_boost', 11],
  ];
  for (const [id, points] of presets) {
    it('opens the ' + id + ' lesson with the correct total', () => {
      calc.preset = id;
      calc.ngOnChanges();
      expect(calc.calculation.total).toBe(points);
      calc.gameweek = 18;
      calc.ngOnChanges();
      expect(calc.special).toBeNull();
      expect(calc.bonuses).toEqual([]);
    });
  }

  it('never multiplies Sniper or regular bonuses', () => {
    calc.double = true;
    calc.choose('sniper');
    calc.toggleBonus(2);
    calc.pick = [3, 0];
    expect(calc.calculation.total).toBe(14 + 6 + 2);
  });

  it('uses signed margins for Precision and rejects identical Second Chance picks', () => {
    calc.pick = [0, 3];
    calc.choose('precision');
    expect(calc.calculation.extra).toBe(0);
    calc.choose('second_chance');
    calc.backup = [0, 3];
    expect(calc.calculation.total).toBeNull();
    calc.backup = [3, 0];
    expect(calc.calculation.total).toBe(7);
    calc.pick = [3, 0];
    calc.backup = [2, 2];
    expect(calc.calculation.total).toBe(7);
  });

  it('requires the right number of bonus picks and only awards hits', () => {
    calc.toggleBonus(3);
    calc.toggleBonus(1);
    calc.toggleBonus(2);
    expect(calc.bonuses).toEqual([3, 1]);
    expect(calc.calculation.bonus).toBe(1);
    calc.choose('bonus_boost');
    expect(calc.calculation.bonus).toBe(2);
    calc.toggleBonus(3);
    calc.toggleBonus(2);
    expect(calc.calculation.bonus).toBe(6);
    calc.toggleBonus(1);
    calc.toggleBonus(2);
    expect(calc.calculation.total).toBeNull();
  });

  it('continues the onboarding pick with 2×, then resets all selections', () => {
    calc.example = {home: 3, away: 0, bonus: 2};
    calc.ngOnChanges();
    expect(calc.calculation.total).toBe(16);
    calc.reset();
    expect(calc.calculation.total).toBe(2);
    expect(calc.special).toBeNull();
    expect(calc.bonuses).toEqual([]);
  });

  it('recalculates while editing and hides the GW19 options for classic weeks', () => {
    TestBed.configureTestingModule({imports: [PointsCalculatorComponent]});
    const view = TestBed.createComponent(PointsCalculatorComponent);
    view.detectChanges();
    const el: HTMLElement = view.nativeElement;
    const away = el.querySelector<HTMLSelectElement>('select[aria-label="Your pick Team B"]')!;
    expect(away.value).toBe('1');
    away.value = '0';
    away.dispatchEvent(new Event('change'));
    view.detectChanges();
    expect(el.querySelector('footer b')?.textContent).toContain('7 pts');
    expect(el.querySelectorAll('details').length).toBe(3);
    view.componentRef.setInput('gameweek', 18);
    view.detectChanges();
    expect(el.querySelectorAll('details').length).toBe(1);
    expect(el.textContent).not.toContain('Try an example');
  });
});

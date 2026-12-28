import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Gw19WelcomeComponent } from './gw19-welcome.component';

describe('Gameweek 19 tour', () => {
  let fixture: ComponentFixture<Gw19WelcomeComponent>;
  let tour: Gw19WelcomeComponent;
  let dialog: HTMLDialogElement;
  let seen: Set<string>;

  function click(selector: string) {
    dialog.querySelector<HTMLButtonElement>(selector)!.click();
    fixture.detectChanges();
  }

  beforeEach(() => {
    seen = new Set();
    spyOn(Storage.prototype, 'getItem').and.callFake(key => seen.has(key) ? '1' : null);
    spyOn(Storage.prototype, 'setItem').and.callFake(key => { seen.add(key); });
    TestBed.configureTestingModule({ imports: [Gw19WelcomeComponent] });
    fixture = TestBed.createComponent(Gw19WelcomeComponent);
    tour = fixture.componentInstance;
    fixture.detectChanges();
    dialog = fixture.nativeElement.querySelector('dialog');
  });

  it('shows once per account on the device and only marks a displayed tour', () => {
    expect(tour.open(0)).toBeFalse();
    expect(tour.open(5)).toBeTrue();
    expect(tour.open(6)).toBeFalse();
    click('.skip');
    expect(tour.open(6)).toBeTrue();
    click('.skip');
    expect(seen.size).toBe(2);
    const fresh = TestBed.createComponent(Gw19WelcomeComponent);
    fresh.detectChanges();
    expect(fresh.componentInstance.open(5)).toBeFalse();
    expect(fresh.componentInstance.open(6)).toBeFalse();
  });

  it('remembers a dismissal in memory when browser storage is unavailable', () => {
    (Storage.prototype.getItem as jasmine.Spy).and.throwError('blocked');
    expect(tour.open(7)).toBeTrue();
    click('.skip');
    expect(tour.open(7)).toBeFalse();
    tour.replay();
    expect(dialog.open).toBeTrue();
  });

  it('carries the pick and independent bonus through to the calculator', () => {
    const example = jasmine.createSpy();
    tour.calculator.subscribe(example);
    tour.replay();
    expect(dialog.querySelector('.total')!.textContent).toContain('2 pts');
    const away = dialog.querySelector<HTMLSelectElement>('select[aria-label="Team B prediction"]')!;
    away.value = '0';
    away.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(dialog.querySelector('.total')!.textContent).toContain('7 pts');
    click('.next');
    click('.answer');
    expect(dialog.querySelector('.summary')!.textContent).toContain('3 points');
    click('.next');
    click('.choice:first-child');
    click('.choice:nth-child(2)');
    click('.next');
    expect(dialog.querySelectorAll('.special').length).toBe(6);
    click('.next');
    expect(dialog.querySelector('.total')!.textContent).toContain('17 pts');
    click('.calculator');
    expect(dialog.open).toBeFalse();
    expect(example).toHaveBeenCalledOnceWith({home: 3, away: 0, bonus: 1, secondBonus: 2});
    tour.replay();
    fixture.detectChanges();
    expect(dialog.querySelector('.total')!.textContent).toContain('2 pts');
  });

  it('allows a missed bonus and opens Rules after the last step', () => {
    const rules = jasmine.createSpy();
    tour.rules.subscribe(rules);
    tour.open(5);
    click('.next');
    click('.next');
    click('.choice:last-child');
    click('.next');
    click('.back');
    expect(dialog.querySelector('.summary')!.textContent).toContain('Miss');
    click('.next');
    click('.next');
    expect(dialog.querySelector('.total')!.textContent).toContain('4 pts');
    click('.next');
    expect(dialog.open).toBeFalse();
    expect(rules).toHaveBeenCalledTimes(1);
  });
});

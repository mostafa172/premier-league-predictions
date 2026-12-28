import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { PointsCalculatorComponent } from '../points-calculator/points-calculator.component';
import { RulebookComponent } from './rulebook.component';

describe('Rulebook', () => {
  let view: ComponentFixture<RulebookComponent>;
  let book: RulebookComponent;
  let dialog: HTMLDialogElement;

  beforeEach(() => {
    TestBed.configureTestingModule({imports: [RulebookComponent]});
    view = TestBed.createComponent(RulebookComponent);
    book = view.componentInstance;
    view.detectChanges();
    dialog = view.nativeElement.querySelector('dialog');
  });

  function click(selector: string) {
    dialog.querySelector<HTMLElement>(selector)!.click();
    view.detectChanges();
  }

  function calculator(): PointsCalculatorComponent {
    return view.debugElement.query(By.directive(PointsCalculatorComponent)).componentInstance;
  }

  it('opens on the selected gameweek and switches scoring versions', () => {
    book.open(18);
    view.detectChanges();
    expect(dialog.querySelectorAll('.topics button').length).toBe(2);
    expect(dialog.querySelector('.replay')).toBeNull();
    click('.topics button:nth-child(2)');
    expect(dialog.textContent).toContain('2 + 2 = 4');
    expect(dialog.textContent).toContain('earn zero points');
    expect(dialog.textContent).not.toContain('Bonus Expert');
    click('.switch');
    expect(dialog.querySelectorAll('.topics button').length).toBe(4);
    click('.topics button:nth-child(2)');
    expect(dialog.textContent).toContain('1 + 2 = 3');
    expect(dialog.textContent).toContain('Perfect Ten also earns Oracle');
    expect(dialog.textContent).toContain('7 bonus hits and 9 base bonus points before Boost');
    click('footer button');
    expect(calculator().gameweek).toBe(19);
    click('.switch');
    expect(calculator().classic).toBeTrue();
    click('.back');
    expect(dialog.textContent).toContain('Classic · GW1–18');
  });

  it('shows all six specials and loads a matching calculator preset', () => {
    book.open(25);
    view.detectChanges();
    click('.topics button:last-child');
    expect(dialog.querySelectorAll('details').length).toBe(6);
    expect(dialog.textContent).toContain('locked pick keeps its 2×');
    click('.precision summary');
    expect(dialog.querySelector<HTMLDetailsElement>('details.precision')!.open).toBeTrue();
    click('.precision button');
    expect(calculator().preset).toBe('precision');
    click('.back');
    expect(book.topic).toBe('Specials');
    click('footer button');
    expect(calculator().preset).toBeNull();
  });

  it('opens a tour calculation and clears the example after leaving', () => {
    const example = {home: 3, away: 1, bonus: 1} as const;
    book.calculate(example);
    view.detectChanges();
    expect(dialog.open).toBeTrue();
    expect(calculator().example).toEqual(example);
    click('.back');
    click('footer button');
    expect(calculator().example).toBeNull();
  });

  it('waits for closing before replaying the tour once', fakeAsync(() => {
    spyOn(window, 'matchMedia').and.returnValue({ matches: false } as MediaQueryList);
    const replay = jasmine.createSpy();
    book.replay.subscribe(replay);
    book.open(19);
    view.detectChanges();
    click('.replay');
    click('.replay');
    expect(replay).not.toHaveBeenCalled();
    tick(200);
    expect(dialog.open).toBeFalse();
    expect(replay).toHaveBeenCalledTimes(1);
  }));
});

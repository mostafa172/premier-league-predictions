import { ComponentFixture, fakeAsync, TestBed, tick } from '@angular/core/testing';
import { Fixture } from '../../models/fixture.model';
import { BonusPickComponent } from './bonus-pick.component';

describe('Bonus pick', () => {
  const match: Fixture = {
    id: 10, gameweek: 19, status: 'upcoming', homeTeamId: 1, awayTeamId: 2,
    matchDate: new Date(), deadline: new Date(),
    homeTeam: { id: 1, name: 'Team A', abbreviation: 'AAA' },
    awayTeam: { id: 2, name: 'Team B', abbreviation: 'BBB' },
    bonusMenu: {
      model: 'league-v1', publishedAt: '2026-12-31T12:00:00Z',
      choices: [
        { kind: 'total_at_least', threshold: 2, points: 1, probability: .7 },
        { kind: 'clean_sheet', side: 'away', points: 2, probability: .42 },
        { kind: 'win_by_at_least', side: 'home', threshold: 3, points: 3, probability: .2 }
      ]
    }
  };
  let view: ComponentFixture<BonusPickComponent>;
  let root: HTMLElement;
  let change: jasmine.Spy;

  const button = (selector: string) => root.querySelector<HTMLButtonElement>(selector)!;
  const open = () => {
    button('.pick').click();
    view.detectChanges();
    return root.querySelector('dialog')!;
  };

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [BonusPickComponent] });
    view = TestBed.createComponent(BonusPickComponent);
    view.componentRef.setInput('fixture', match);
    view.componentRef.setInput('homeScore', 0);
    view.componentRef.setInput('awayScore', 2);
    root = view.nativeElement;
    change = jasmine.createSpy();
    view.componentInstance.pickChange.subscribe(change);
    view.detectChanges();
  });

  it('keeps the original reward tiers on single, paired and boosted picks', () => {
    view.componentRef.setInput('pick', 2);
    view.detectChanges();
    expect(button('.pick strong').dataset['bonusTier']).toBe('2');
    view.componentRef.setInput('secondPick', 3);
    for (const boost of [null, 'bonus_boost']) {
      view.componentRef.setInput('boost', boost);
      view.detectChanges();
      const tickets = Array.from(root.querySelectorAll<HTMLElement>('.pick .special-ticket'));
      expect(tickets.map(t => t.dataset['bonusTier'])).toEqual(['2', '3']);
      expect(tickets.map(t => t.querySelector('strong')?.textContent)).toEqual(boost ? ['+4', '+6'] : ['+2', '+3']);
    }
  });

  it('warns only when one gameweek pick remains', () => {
    view.componentRef.setInput('used', 8);
    view.detectChanges();
    const dialog = open();
    expect(dialog.querySelector('.last-pick')).toBeNull();
    button('[data-bonus-tier="1"]').click();
    view.detectChanges();
    expect(dialog.querySelector('.last-pick i')).toBeTruthy();
    button('[data-bonus-tier="2"]').click();
    view.detectChanges();
    expect(dialog.querySelector('.last-pick')).toBeNull();
  });

  it('confirms two choices together and closes after the animation', fakeAsync(() => {
    spyOn(window, 'matchMedia').and.returnValue({ matches: false } as MediaQueryList);
    const dialog = open();
    expect(dialog.open).toBeTrue();
    expect(dialog.querySelector('.score')!.textContent).toContain('0 – 2');
    const choices = dialog.querySelectorAll<HTMLButtonElement>('.option');
    expect(choices.length).toBe(3);
    expect(choices[1].textContent).toContain('Team B clean sheet');
    expect(choices[2].textContent).toContain('Team A win by 3+');
    choices[1].click();
    choices[2].click();
    expect(change).not.toHaveBeenCalled();
    button('.confirm').click();
    expect(change).toHaveBeenCalledOnceWith({pick: 2, secondPick: 3, removed: []});
    expect(dialog.open).toBeTrue();
    tick(250);
    expect(dialog.open).toBeFalse();
  }));

  it('distinguishes a missing halftime split from a verified goalless half', () => {
    const fixture: Fixture = { ...match, status: 'finished', bonusMenu: {
      ...match.bonusMenu!, choices: [
        { kind: 'half_goalless', half: 'first', points: 1, probability: .6 },
        ...match.bonusMenu!.choices.slice(1)
      ]
    }};
    view.componentRef.setInput('fixture', fixture);
    view.componentRef.setInput('pick', 1);
    view.componentRef.setInput('locked', true);
    view.detectChanges();
    expect(root.textContent).toContain('No goals in the first half');
    expect(root.textContent).toContain('Halftime score pending');
    view.componentRef.setInput('fixture', { ...fixture, halftimeHome: 0, halftimeAway: 0 });
    view.componentRef.setInput('bonusPoints', 1);
    view.detectChanges();
    expect(root.textContent).not.toContain('pending');
    expect(root.textContent).toContain('+1 bonus pt');
  });

  it('allows clearing a selected pick with reduced motion', () => {
    spyOn(window, 'matchMedia').and.returnValue({ matches: true } as MediaQueryList);
    view.componentRef.setInput('pick', 2);
    view.detectChanges();
    expect(button('.pick').textContent).toContain('Team B clean sheet');
    const dialog = open();
    expect(dialog.querySelector('[aria-pressed=true]')!.textContent).toContain('Team B clean sheet');
    button('.option[aria-pressed=true]').click();
    button('.confirm').click();
    expect(change).toHaveBeenCalledOnceWith({pick: null, secondPick: null, removed: []});
    expect(dialog.open).toBeFalse();
  });

  it('dismisses on backdrop, close or Escape without changing the pick', fakeAsync(() => {
    const dialog = open();
    dialog.querySelector('section')!.click();
    tick(250);
    expect(dialog.open).toBeTrue();
    dialog.click();
    tick(250);
    expect(dialog.open).toBeFalse();
    open().dispatchEvent(new Event('cancel', { cancelable: true }));
    tick(250);
    expect(dialog.open).toBeFalse();
    open();
    button('.close-btn').click();
    tick(250);
    expect(dialog.open).toBeFalse();
    expect(change).not.toHaveBeenCalled();
  }));

  it('locks an open drawer and shows only the awarded bonus at full time', () => {
    const dialog = open();
    view.componentRef.setInput('locked', true);
    view.componentRef.setInput('pick', 3);
    view.componentRef.setInput('bonusPoints', 0);
    view.componentRef.setInput('fixture', { ...match, status: 'finished' });
    view.detectChanges();
    expect(dialog.open).toBeFalse();
    expect(root.querySelector('button')).toBeNull();
    expect(root.textContent).toContain('0 bonus pts');
    expect(change).not.toHaveBeenCalled();
  });

  it('shows no control without a published menu', () => {
    view.componentRef.setInput('fixture', { ...match, bonusMenu: null });
    view.detectChanges();
    expect(root.querySelector('button')).toBeNull();
  });

  it('previews doubling and only applies on confirmation', fakeAsync(() => {
    const apply = change;
    view.componentRef.setInput('boost', 'bonus_boost');
    view.detectChanges();
    const dialog = open();
    expect(button('.confirm').disabled).toBeTrue();
    dialog.querySelectorAll<HTMLButtonElement>('.option')[2].click();
    view.detectChanges();
    expect(apply).not.toHaveBeenCalled();
    expect(button('.option[aria-pressed=true]').textContent).toContain('+6');
    button('.confirm').click();
    tick(250);
    expect(dialog.open).toBeFalse();
    expect(apply).toHaveBeenCalledOnceWith({ removed: [], pick: 3, secondPick: null });
  }));

  it('discards unconfirmed picks and allows replacing one of two distinct picks', fakeAsync(() => {
    spyOn(window, 'matchMedia').and.returnValue({ matches: false } as MediaQueryList);
    const apply = change;
    view.componentRef.setInput('pick', 2);

    view.detectChanges();
    const dialog = open();
    const options = dialog.querySelectorAll<HTMLButtonElement>('.option');
    options[0].click();
    button('.close-btn').click();
    tick(250);
    open();
    view.detectChanges();
    expect(button('.confirm').disabled).toBeFalse();
    expect(apply).not.toHaveBeenCalled();
    options[2].click();
    view.detectChanges();
    expect(options[0].disabled).toBeTrue();
    options[1].click();
    view.detectChanges();
    options[0].click();
    view.detectChanges();
    button('.confirm').click();
    button('.confirm').click();
    expect(dialog.open).toBeTrue();
    tick(250);
    expect(dialog.open).toBeFalse();
    expect(apply).toHaveBeenCalledOnceWith({ removed: [], pick: 3, secondPick: 1 });
  }));

  it('requires a reviewed replacement at ten and rejects a newly locked source', () => {
    const slot = {fixture: {...match, id: 11}, choice: match.bonusMenu!.choices[0], keepOne: false};
    view.componentRef.setInput('used', 10);
    view.componentRef.setInput('slots', [slot]);
    open();
    button('.option').click();
    view.detectChanges();
    expect(button('.confirm').disabled).toBeTrue();
    button('.option:not([data-bonus-tier])').click();
    view.detectChanges();
    expect(button('.confirm').disabled).toBeFalse();
    view.componentRef.setInput('slots', []);
    view.detectChanges();
    expect(button('.confirm').disabled).toBeTrue();
    expect(change).not.toHaveBeenCalled();
  });

  it('shows both tickets with only the awarded points at full time', () => {
    view.componentRef.setInput('locked', true);
    view.componentRef.setInput('pick', 3);
    view.componentRef.setInput('secondPick', 1);
    view.componentRef.setInput('bonusPoints', 1);
    view.componentRef.setInput('fixture', { ...match, status: 'finished' });
    view.detectChanges();
    expect(root.querySelectorAll('.special-ticket').length).toBe(2);
    expect(root.textContent).toContain('+1 bonus pt');
    expect(root.textContent).not.toContain('+3');
  });
});

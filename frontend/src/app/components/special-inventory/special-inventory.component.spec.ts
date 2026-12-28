import { ComponentFixture, fakeAsync, TestBed, tick } from '@angular/core/testing';
import { Special, SpecialEntry, SpecialInventoryComponent } from './special-inventory.component';

describe('Special inventory', () => {
  let view: ComponentFixture<SpecialInventoryComponent>;
  let sheet: SpecialInventoryComponent;
  let dialog: HTMLDialogElement;
  let activate: jasmine.Spy;
  let remove: jasmine.Spy;

  const entry = (special: Special, locked = false): SpecialEntry => ({
    special, gameweek: 19, targets: [{ fixtureId: 1, label: 'Team A v Team B', locked }],
  });
  function click(selector: string) {
    const button = dialog.querySelector<HTMLButtonElement>(selector)!;
    button.click();
    view.detectChanges();
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [SpecialInventoryComponent] });
    view = TestBed.createComponent(SpecialInventoryComponent);
    sheet = view.componentInstance;
    activate = jasmine.createSpy();
    remove = jasmine.createSpy();
    sheet.activate.subscribe(activate);
    sheet.remove.subscribe(remove);
    spyOn(window, 'matchMedia').and.returnValue({ matches: true } as MediaQueryList);
    view.detectChanges();
    dialog = view.nativeElement.querySelector('dialog');
  });

  it('does not open for a classic gameweek', () => {
    sheet.gameweek = 18;
    sheet.open();
    expect(dialog.open).toBeFalse();
  });

  it('offers all six specials and explains Precision', () => {
    sheet.open();
    expect(dialog.querySelectorAll('.option').length).toBe(6);
    click('.option.precision');
    expect(dialog.textContent).toContain('4 extra points');
    click('.primary');
    expect(dialog.open).toBeFalse();
    expect(activate).toHaveBeenCalledOnceWith('precision');
  });

  it('switches directly after the warning, without removing the previous selection first', () => {
    sheet.active = entry('sniper');
    sheet.open();
    view.detectChanges();
    expect(dialog.textContent).toContain('Available · 5');
    click('.option.precision');
    expect(dialog.textContent).toContain('Switching to Precision will remove Sniper');
    expect(dialog.textContent).toContain('Switch to Precision');
    click('.primary');
    expect(activate).toHaveBeenCalledOnceWith('precision');
    expect(remove).not.toHaveBeenCalled();
  });

  it('shows the selected match and allows removal before kickoff', () => {
    sheet.active = entry('precision');
    sheet.dirty = true;
    sheet.open();
    view.detectChanges();
    expect(dialog.textContent).toContain('Selected · Unsaved');
    click('.option.precision');
    expect(dialog.textContent).toContain('Team A v Team B');
    click('.remove');
    expect(remove).toHaveBeenCalledTimes(1);
  });

  it('prevents removing a partially locked Twin Double but allows moving the open pick', () => {
    sheet.doubleLocked = true;
    sheet.active = entry('twin_double', true);
    sheet.active.targets.push({ fixtureId: 2, label: 'Team C v Team D', locked: false });
    sheet.open();
    view.detectChanges();
    click('.option.twin_double');
    expect(dialog.querySelector('.remove')).toBeNull();
    expect(dialog.textContent).toContain('Move remaining 2×');
    click('.back');
    click('.option.bonus_boost');
    expect(dialog.textContent).toContain('Twin Double is locked');
    click('.primary');
    expect(activate).toHaveBeenCalledOnceWith('twin_double');
    expect(remove).not.toHaveBeenCalled();
  });

  it('blocks multiplier specials when the regular double is already locked', () => {
    sheet.doubleLocked = true;
    sheet.open();
    for (const id of ['triple', 'twin_double']) {
      click('.option.' + id);
      expect(dialog.querySelector<HTMLButtonElement>('.primary')?.disabled).toBeTrue();
      click('.back');
    }
    click('.option.bonus_boost');
    click('.primary');
    expect(activate).toHaveBeenCalledOnceWith('bonus_boost');
  });

  it('prevents switching or moving a locked special', () => {
    sheet.active = entry('triple', true);
    sheet.open();
    view.detectChanges();
    click('.option.triple');
    expect(dialog.querySelector('.primary, .remove')).toBeNull();
    click('.back');
    click('.option.sniper');
    expect(dialog.querySelector('.primary, .remove')).toBeNull();
  });

  it('keeps another gameweek’s reserved and used specials read-only', () => {
    sheet.gameweek = 20;
    sheet.entries = [entry('sniper', true), { ...entry('bonus_boost'), gameweek: 21 }];
    sheet.open();
    view.detectChanges();
    expect(dialog.querySelectorAll('.option').length).toBe(4);
    click('.tabs button:last-child');
    expect(dialog.querySelectorAll('.option').length).toBe(2);
    click('.option.bonus_boost');
    expect(dialog.textContent).toContain('Reserved in Gameweek 21');
    expect(dialog.querySelector('.primary')).toBeNull();
    click('.back');
    click('.option.sniper');
    expect(dialog.textContent).toContain('Used in Gameweek 19');
    expect(dialog.querySelector('.primary')).toBeNull();
  });

  it('checks the lock again after the dismissal animation', fakeAsync(() => {
    (window.matchMedia as jasmine.Spy).and.returnValue({ matches: false });
    sheet.active = entry('second_chance');
    sheet.open();
    view.detectChanges();
    click('.option.triple');
    click('.primary');
    expect(dialog.open).toBeTrue();
    expect(activate).not.toHaveBeenCalled();
    sheet.active.targets[0].locked = true;
    tick(220);
    expect(dialog.open).toBeFalse();
    expect(activate).not.toHaveBeenCalled();
  }));

  it('dismisses on backdrop or Escape without activating', () => {
    sheet.open();
    click('.option.bonus_boost');
    dialog.click();
    expect(dialog.open).toBeFalse();
    sheet.open();
    dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
    expect(dialog.open).toBeFalse();
    expect(activate).not.toHaveBeenCalled();
  });
});

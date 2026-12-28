import { Component, ElementRef, EventEmitter, Input, Output, ViewChild } from '@angular/core';
import { awards } from '../points-calculator/points-calculator.component';
import { Special, specialInfo, specialNames } from '../special-inventory/special-inventory.component';

@Component({
  standalone: true,
  selector: 'app-gw19-welcome',
  templateUrl: './gw19-welcome.component.html',
  styleUrls: ['./gw19-welcome.component.scss'],
})
export class Gw19WelcomeComponent {
  @ViewChild('sheet', { static: true }) sheet!: ElementRef<HTMLDialogElement>;
  @ViewChild('page', { static: true }) page!: ElementRef<HTMLElement>;
  @Input() darkMode = false;
  @Output() toggleTheme = new EventEmitter<void>();
  @Output() rules = new EventEmitter<void>();
  @Output() calculator = new EventEmitter<{ home: number; away: number; bonus: 0 | 1 | 2 | 3; secondBonus?: 1 | 2 | 3 }>();

  private readonly seen = new Set<number>();
  readonly titles = ['More ways to score', 'A draw is worth 3', 'Pick up to two bonuses', 'Meet your specials', 'Try your weekly double'];
  readonly actions = ['Next · Draws', 'Next · Bonuses', 'Next · Specials', 'See your total', 'Open rulebook'];
  readonly goals = Array.from({length: 11}, (_, n) => n);
  readonly teams = ['Team A', 'Team B'];
  readonly bonuses = [
    { tier: 1, label: 'Team A to score 2+ goals' },
    { tier: 2, label: 'Team A to keep a clean sheet' },
    { tier: 3, label: '5+ total goals' },
  ] as const;
  readonly specials = Object.keys(specialNames) as Special[];
  readonly names = specialNames;
  readonly info = specialInfo;
  step = 0;
  pick: [number, number] = [3, 1];
  answer = 0;
  picks: (1 | 2 | 3)[] = [];

  toggle(tier: 1 | 2 | 3) {
    if (this.picks.includes(tier)) this.picks = this.picks.filter(p => p !== tier);
    else if (this.picks.length < 2) this.picks.push(tier);
  }
  selected: Special = 'sniper';

  get score() { return awards(this.pick, [3, 0], false); }
  // Only the first two options hit for this fixed 3–0 result.
  get bonusPoints() { return this.picks.reduce<number>((sum, tier) => sum + (tier === 3 ? 0 : tier), 0); }

  open(userId: number): boolean {
    if (!Number.isSafeInteger(userId) || userId < 1 || this.seen.has(userId) || this.sheet.nativeElement.open) return false;
    const key = 'pl-gw19-tour-seen-' + userId;
    try {
      if (localStorage.getItem(key)) return false;
    } catch {
      // The in-memory record covers browsers with restricted storage.
    }
    this.replay();
    this.seen.add(userId);
    try { localStorage.setItem(key, '1'); } catch { /* Session only. */ }
    return true;
  }

  replay() {
    this.pick = [3, 1];
    this.answer = 0;
    this.picks = [];
    this.selected = 'sniper';
    this.sheet.nativeElement.showModal();
    this.go(0);
  }

  go(step: number) {
    if (step === this.titles.length) {
      this.sheet.nativeElement.close();
      this.rules.emit();
      return;
    }
    this.step = step;
    this.page.nativeElement.scrollTop = 0;
    this.page.nativeElement.focus({ preventScroll: true });
  }

  calculate() {
    this.sheet.nativeElement.close();
    this.calculator.emit({ home: this.pick[0], away: this.pick[1], bonus: this.picks[0] ?? 0, ...(this.picks[1] ? {secondBonus: this.picks[1]} : {}) });
  }
}

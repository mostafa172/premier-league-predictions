import { Component, Input, OnChanges } from '@angular/core';
import { BonusPick } from '../../models/fixture.model';
import { Special, specialInfo, specialNames } from '../special-inventory/special-inventory.component';

type Score = [number, number];

// Keep these itemized awards in sync with backend/src/services/scoring.ts.
export function awards([a, b]: Score, [home, away]: Score, classic: boolean) {
  const margin = a - b === home - away;
  const exact = a === home && b === away;
  const outcome = Math.sign(a - b) === Math.sign(home - away);
  const lines = [
    { label: 'Outcome', points: outcome ? (classic && home === away ? 2 : 1) : 0 },
    { label: 'Goal difference', points: margin ? 2 : 0 },
  ];
  if (!classic) {
    lines.push({ label: 'Team A goals', points: Number(a === home) },
      { label: 'Team B goals', points: Number(b === away) });
  }
  lines.push({ label: 'Exact score', points: exact ? (classic ? 4 : 2) : 0 });
  return { lines, exact, margin, points: lines.reduce((sum, line) => sum + line.points, 0) };
}

@Component({
  standalone: true,
  selector: 'app-points-calculator',
  templateUrl: './points-calculator.component.html',
  styleUrls: ['./points-calculator.component.scss'],
})
export class PointsCalculatorComponent implements OnChanges {
  @Input() gameweek = 19;
  @Input() example: {home: number; away: number; bonus: 0 | BonusPick; secondBonus?: BonusPick} | null = null;
  @Input() preset: Special | null = null;

  readonly goals = Array.from({ length: 21 }, (_, i) => i);
  readonly rows = [
    { key: 'pick', label: 'Your pick' },
    { key: 'backup', label: 'Backup' },
    { key: 'result', label: 'Final result' },
  ] as const;
  readonly names = specialNames;
  readonly info = specialInfo;
  readonly specials = Object.keys(specialNames) as Special[];
  readonly options = [
    { tier: 1, label: 'Team A to score 2+ goals', hit: ([a]: Score) => a >= 2 },
    { tier: 2, label: 'Team A to keep a clean sheet', hit: ([, b]: Score) => b === 0 },
    { tier: 3, label: '5+ total goals', hit: ([a, b]: Score) => a + b >= 5 },
  ] as const;

  pick: Score = [3, 1];
  result: Score = [3, 0];
  backup: Score = [3, 0];
  double = false;
  special: Special | null = null;
  bonuses: BonusPick[] = [];
  specialOpen = false;
  bonusOpen = false;
  mathOpen = false;

  get classic() { return this.gameweek < 19; }

  ngOnChanges() {
    this.reset();
    if (!this.classic && this.example) {
      this.pick = [this.example.home, this.example.away];
      this.double = true;
      if (this.example.bonus) this.bonuses = [this.example.bonus];
      if (this.example.secondBonus) this.toggleBonus(this.example.secondBonus);
    } else if (!this.classic && this.preset) {
      this.choose(this.preset);
      this.specialOpen = !this.bonusOpen;
      this.pick = [3, 0];
      if (this.preset === 'second_chance') {
        this.result = [3, 1];
        this.backup = [3, 1];
        this.double = true;
      } else if (this.preset === 'precision') {
        this.pick = [3, 1];
        this.result = [2, 0];
      } else if (this.preset === 'bonus_boost') this.bonuses = [2];
    }
  }

  reset() {
    this.pick = [3, 1];
    this.result = [3, 0];
    this.backup = [3, 0];
    this.double = false;
    this.special = null;
    this.bonuses = [];
    this.bonusOpen = this.specialOpen = this.mathOpen = false;
  }

  choose(id: Special) {
    this.special = this.special === id ? null : id;
    if (this.special === 'bonus_boost') {
      this.specialOpen = false;
      this.bonusOpen = true;
    }
  }

  reveal(scroll: HTMLElement, bonusPanel: HTMLDetailsElement) {
    if (this.special === 'second_chance') scroll.scrollTop = 0;
    if (this.special === 'bonus_boost') {
      requestAnimationFrame(() => bonusPanel.scrollIntoView({ block: 'nearest' }));
    }
  }

  toggleBonus(tier: BonusPick) {
    if (this.bonuses.includes(tier)) this.bonuses = this.bonuses.filter(b => b !== tier);
    else if (this.bonuses.length < 2) this.bonuses.push(tier);
  }

  get calculation() {
    const id = this.classic ? null : this.special;
    const first = awards(this.pick, this.result, this.classic);
    const backup = awards(this.backup, this.result, this.classic);
    const best = id === 'second_chance' && backup.points > first.points ? backup : first;
    const fixed = id === 'triple' || id === 'twin_double';
    const multiplier = id === 'triple' ? 3 : fixed || this.double ? 2 : 1;
    const match = best.points * multiplier;
    let extra = 0;
    if (id === 'precision' && first.margin) extra = 4;
    if (id === 'sniper' && first.exact) extra = 6;
    const bonus = this.classic ? 0 : this.options.reduce((sum, option) =>
      sum + (this.bonuses.includes(option.tier) && option.hit(this.result)
        ? option.tier * (id === 'bonus_boost' ? 2 : 1) : 0), 0);
    let hint = '';
    if (id === 'second_chance' && this.pick.every((n, i) => n === this.backup[i])) hint = 'Use different scores';
    if (id === 'bonus_boost' && !this.bonuses.length) hint = 'Choose a bonus';
    return { first, backup, best, fixed, multiplier, match, extra, bonus, hint,
      total: hint ? null : match + extra + bonus };
  }
}

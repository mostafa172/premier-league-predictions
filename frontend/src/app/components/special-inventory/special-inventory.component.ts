import { Component, ElementRef, EventEmitter, Input, OnDestroy, Output, ViewChild } from '@angular/core';

export const specialNames = {
  triple: 'Triple',
  twin_double: 'Twin Double',
  sniper: 'Sniper',
  precision: 'Precision',
  second_chance: 'Second Chance',
  bonus_boost: 'Bonus Boost',
} as const;

export type Special = keyof typeof specialNames;

export interface SpecialEntry {
  special: Special;
  gameweek: number;
  targets: { fixtureId: number; label: string; locked: boolean }[];
}

const specials = Object.keys(specialNames) as Special[];
export const specialInfo: Record<Special, { icon: string; summary: string; description: string; bonus?: boolean }> = {
  triple: {
    icon: 'M13 2 4 14h7l-1 8 10-13h-8z',
    summary: 'Upgrade your 2× to 3×',
    description: 'Your weekly 2× becomes 3× on one fixture. Bonus points stay separate.',
  },
  twin_double: {
    icon: 'M8 4 2 14h5l-1 6 7-11H8z M19 4l-6 10h4l-1 6 7-11h-5z',
    summary: 'Use 2× on two matches',
    description: 'Double the match points on two different fixtures. Each 2× locks at its own kickoff. Once either locks, you can move the other but cannot cancel Twin Double. If the other fixture is deferred, move its 2× before the last available kickoff. Otherwise Twin Double is refunded and the locked pick keeps its 2×.',
  },
  sniper: {
    icon: 'M12 2v5M12 17v5M2 12h5m10 0h5M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0',
    summary: 'Extra points for an exact score',
    description: 'An exact score earns 6 extra points after any multiplier. Both teams’ scores must match.',
  },
  precision: {
    icon: 'M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5M8 12l3 3 5-6',
    summary: 'Match the goal difference',
    description: 'Earn 4 extra points after any multiplier for the right goal difference. A 3–1 prediction qualifies for a 2–0 win. Draws count too.',
  },
  second_chance: {
    icon: 'M3 10a9 9 0 1 1 2 8M3 4v6h6M10 8l6 4-6 4z',
    summary: 'Keep the better of two scores',
    description: 'Enter two different scorelines on one fixture. Only the higher match score counts. Your 2× applies once, even if the backup wins.',
  },
  bonus_boost: {
    icon: 'M4 12l8-8 8 8M4 20l8-8 8 8',
    summary: 'Double all bonus rewards on one match',
    description: 'Double each correct bonus on this match. If +2 and +3 both hit, you earn 10. Your match points stay separate.',
    bonus: true,
  },
};

@Component({
  standalone: true,
  selector: 'app-special-inventory',
  templateUrl: './special-inventory.component.html',
  styleUrls: ['./special-inventory.component.scss'],
})
export class SpecialInventoryComponent implements OnDestroy {
  @Input() gameweek = 19;
  @Input() entries: SpecialEntry[] = [];
  @Input() active: SpecialEntry | null = null;
  @Input() dirty = false;
  @Input() doubleLocked = false;
  @Output() activate = new EventEmitter<Special>();
  @Output() remove = new EventEmitter<void>();

  @ViewChild('drawer', { static: true }) drawer!: ElementRef<HTMLDialogElement>;
  @ViewChild('title', { static: true }) title!: ElementRef<HTMLElement>;
  readonly names = specialNames;
  readonly info = specialInfo;
  history = false;
  detail: Special | null = null;
  closing = false;
  private closeTimer?: ReturnType<typeof setTimeout>;

  get available() {
    return specials.filter(id => id !== this.active?.special && !this.otherWeek(id));
  }

  get groups() {
    if (this.history) {
      const entries = [...this.entries].sort((a, b) => b.gameweek - a.gameweek);
      return [
        { title: 'Reserved', ids: entries.filter(e => !this.locked(e)).map(e => e.special) },
        { title: 'Used', ids: entries.filter(e => this.locked(e)).map(e => e.special) },
      ];
    }
    const available = this.available;
    return [
      { title: 'Selected · ' + (this.dirty ? 'Unsaved' : 'Saved'), ids: this.active ? [this.active.special] : [] },
      { title: 'Match points', ids: available.filter(id => !specialInfo[id].bonus) },
      { title: 'Bonus points', ids: available.filter(id => specialInfo[id].bonus) },
    ];
  }

  otherWeek(id: Special) {
    return this.entries.find(entry => entry.special === id);
  }

  locked(entry: SpecialEntry) {
    return entry.targets.some(target => target.locked);
  }

  needsOpenDouble(id: Special) {
    return this.doubleLocked && (id === 'triple' || id === 'twin_double') && this.active?.special !== id;
  }

  canMove(entry: SpecialEntry) {
    return !this.locked(entry) ||
      (entry.special === 'twin_double' && entry.targets.some(target => !target.locked));
  }

  subtitle(id: Special) {
    const entry = this.active?.special === id ? this.active : this.otherWeek(id);
    if (!entry) return specialInfo[id].summary;
    return (entry === this.active ? '' : 'GW ' + entry.gameweek + ' · ') +
      entry.targets.map(target => target.label).join(' · ');
  }

  open() {
    if (this.gameweek < 19 || this.gameweek > 38 || this.drawer.nativeElement.open) return;
    this.history = false;
    this.detail = null;
    this.drawer.nativeElement.showModal();
    this.drawer.nativeElement.scrollTop = 0;
  }

  view(id: Special | null, history = this.history) {
    if (this.closing) return;
    this.detail = id;
    this.history = history;
    this.drawer.nativeElement.scrollTop = 0;
    this.title.nativeElement.focus({ preventScroll: true });
  }

  choose(id: Special) {
    this.dismiss(() => {
      if (this.otherWeek(id) || this.needsOpenDouble(id)) return;
      if (this.active && (id === this.active.special ? !this.canMove(this.active) : this.locked(this.active))) return;
      this.activate.emit(id);
    });
  }

  removeActive() {
    this.dismiss(() => {
      if (this.active && !this.locked(this.active)) this.remove.emit();
    });
  }

  dismiss(then?: () => void) {
    if (this.closing || !this.drawer.nativeElement.open) return;
    const finish = () => {
      this.drawer.nativeElement.close();
      this.closing = false;
      then?.();
    };
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) finish();
    else {
      this.closing = true;
      this.closeTimer = setTimeout(finish, 220);
    }
  }

  ngOnDestroy() {
    clearTimeout(this.closeTimer);
    this.drawer.nativeElement.close();
  }
}

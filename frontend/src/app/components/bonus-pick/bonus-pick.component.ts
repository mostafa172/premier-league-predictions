import { bonusLabel } from '../../models/bonus-label';
import {
  Component, ElementRef, EventEmitter, Input, OnChanges, OnDestroy, Output, ViewChild,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { awaitingHalftime, BonusChoice, BonusPick, Fixture } from '../../models/fixture.model';

export interface BonusSlot { fixture: Fixture; choice: BonusChoice; keepOne: boolean }
export interface BonusEdit { pick: BonusPick | null; secondPick: BonusPick | null; removed: BonusSlot[] }

@Component({
  standalone: true,
  imports: [NgTemplateOutlet],
  selector: 'app-bonus-pick',
  templateUrl: './bonus-pick.component.html',
  styleUrls: ['./bonus-pick.component.scss'],
})
export class BonusPickComponent implements OnChanges, OnDestroy {
  @Input({ required: true }) fixture!: Fixture;
  @Input() pick: BonusPick | null = null;
  @Input() boost: 'bonus_boost' | null = null;
  @Input() targeting = false;
  @Input() secondPick: BonusPick | null = null;
  @Input() used = 0;
  @Input() slots: BonusSlot[] = [];
  removed: BonusSlot[] = [];
  @Input() homeScore: number | null = null;
  @Input() awayScore: number | null = null;
  @Input() locked = false;
  @Input() bonusPoints = 0;
  @Output() pickChange = new EventEmitter<BonusEdit>();
  @ViewChild('drawer') drawer?: ElementRef<HTMLDialogElement>;

  draft: BonusPick[] = [];
  closing = false;
  private closeTimer?: ReturnType<typeof setTimeout>;

  get selected() {
    return this.fixture.bonusMenu?.choices.find(choice => choice.points === this.pick);
  }

  get second() {
    return this.fixture.bonusMenu?.choices.find(choice => choice.points === this.secondPick);
  }

  get title() {
    return this.boost ? 'Bonus Boost' : 'Bonus pick';
  }

  get ready() {
    return (!this.boost || !!this.draft.length) && this.removed.length === Math.max(0, -this.remaining)
      && this.removed.every(s => this.alternatives.some(a =>
        a.fixture.id === s.fixture.id && a.choice.points === s.choice.points))
      && this.draft.every(value => this.fixture.bonusMenu?.choices.some(choice => choice.points === value));
  }

  get awaitingHalftime(): boolean {
    return awaitingHalftime(this.fixture, this.pick, this.secondPick);
  }

  label(choice: BonusChoice, fixture = this.fixture) {
    return bonusLabel(choice, fixture);
  }

  open() {
    if (this.locked || this.closing || !this.drawer) return;
    this.draft = this.selected ? [this.selected.points] : [];
    this.removed = [];
    if (this.second && this.secondPick !== this.pick) {
      this.draft.push(this.second.points);
    }
    this.drawer.nativeElement.showModal();
  }

  choose(value: BonusPick | null) {
    if (this.locked || this.closing || !this.drawer?.nativeElement.open) return;
    if (value === null) this.draft = [];
    else if (this.draft.includes(value)) this.draft = this.draft.filter(item => item !== value);
    else if (this.draft.length < 2) this.draft.push(value);
    this.removed = [];
  }

  get remaining() {
    return 10 - this.used + Number(!!this.pick) + Number(!!this.secondPick) - this.draft.length;
  }

  get alternatives() {
    return this.slots.filter(s => s.fixture.id !== this.fixture.id);
  }

  removing(slot: BonusSlot) {
    return this.removed.some(s => s.fixture.id === slot.fixture.id && s.choice.points === slot.choice.points);
  }

  unavailable(slot: BonusSlot) {
    return !this.removing(slot) && (this.removed.length >= -this.remaining ||
      (slot.keepOne && this.removed.some(s => s.fixture.id === slot.fixture.id)));
  }

  swap(slot: BonusSlot) {
    if (this.unavailable(slot)) return;
    if (this.removing(slot)) this.removed = this.removed.filter(s =>
      s.fixture.id !== slot.fixture.id || s.choice.points !== slot.choice.points);
    else this.removed.push(slot);
  }

  confirm() {
    if (!this.ready || this.locked || this.closing || !this.drawer?.nativeElement.open) return;
    this.pickChange.emit({ pick: this.draft[0] ?? null, secondPick: this.draft[1] ?? null, removed: this.removed });
    this.dismiss();
  }

  dismiss() {
    if (this.closing || !this.drawer?.nativeElement.open) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.closeNow();
      return;
    }
    this.closing = true;
    this.closeTimer = setTimeout(() => this.closeNow(), 220);
  }

  private closeNow() {
    clearTimeout(this.closeTimer);
    this.drawer?.nativeElement.close();
    this.closing = false;
  }

  ngOnChanges() {
    if (this.locked || !this.fixture.bonusMenu) this.closeNow();
    if (this.removed.length && !this.closing) {
      this.removed = this.removed.filter(s => this.alternatives.some(a =>
        a.fixture.id === s.fixture.id && a.choice.points === s.choice.points));
    }
  }

  ngOnDestroy() {
    this.closeNow();
  }
}

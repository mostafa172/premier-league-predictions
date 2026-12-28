import { Component, ElementRef, EventEmitter, Input, OnDestroy, Output, ViewChild } from '@angular/core';
import { PointsCalculatorComponent } from '../points-calculator/points-calculator.component';
import { Special, specialInfo, specialNames } from '../special-inventory/special-inventory.component';

type Example = { home: number; away: number; bonus: 0 | 1 | 2 | 3; secondBonus?: 1 | 2 | 3 };
type Topic = 'Start' | 'Scoring' | 'Bonuses' | 'Specials';

@Component({
  selector: 'app-rulebook',
  standalone: true,
  imports: [PointsCalculatorComponent],
  templateUrl: './rulebook.component.html',
  styleUrls: ['./rulebook.component.scss']
})
export class RulebookComponent implements OnDestroy {
  @Input() darkMode = false;
  @Output() themeChange = new EventEmitter<void>();
  @Output() replay = new EventEmitter<void>();

  @ViewChild('dialog', {static: true}) private dialog!: ElementRef<HTMLDialogElement>;
  @ViewChild('title', {static: true}) private title!: ElementRef<HTMLElement>;
  @ViewChild('guide') private guide?: ElementRef<HTMLElement>;

  readonly topics: Topic[] = ['Start', 'Scoring', 'Bonuses', 'Specials'];
  readonly specials = (Object.keys(specialNames) as Special[]).map(id => ({
    id, name: specialNames[id], ...specialInfo[id]
  }));
  gameweek = 19;
  topic: Topic = 'Start';
  calculator = false;
  preset: Special | null = null;
  example: Example | null = null;
  closing = false;
  private timer?: ReturnType<typeof setTimeout>;

  get classic() { return this.gameweek < 19; }

  open(gameweek: number) {
    if (this.dialog.nativeElement.open) return;
    this.gameweek = gameweek;
    this.calculator = false;
    this.example = null;
    this.preset = null;
    this.select('Start');
    this.dialog.nativeElement.showModal();
  }

  select(topic: Topic) {
    this.topic = topic;
    this.guide?.nativeElement.scrollTo(0, 0);
  }

  switchRules() {
    this.gameweek = this.classic ? 19 : 18;
    this.example = null;
    this.preset = null;
    this.select('Start');
  }

  calculate(example: Example) {
    this.open(19);
    this.example = example;
    this.showCalculator();
  }

  showCalculator(preset: Special | null = null) {
    this.preset = preset;
    this.calculator = true;
    this.title.nativeElement.focus();
  }

  back() {
    this.example = null;
    this.calculator = false;
    this.title.nativeElement.focus();
  }

  dismiss(replay = false) {
    if (this.closing || !this.dialog.nativeElement.open) return;
    const finish = () => {
      this.dialog.nativeElement.close();
      this.closing = false;
      this.calculator = false;
      if (replay) this.replay.emit();
    };
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) finish();
    else {
      this.closing = true;
      this.timer = setTimeout(finish, 200);
    }
  }

  ngOnDestroy() {
    clearTimeout(this.timer);
    this.dialog.nativeElement.close();
  }
}

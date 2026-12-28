import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { environment } from 'src/environments/environment';
import { BonusChoice } from '../../models/fixture.model';
import { bonusLabel } from '../../models/bonus-label';

interface Team { name: string; logoUrl?: string }
interface Match {
  id: number; gameweek: number; matchDate: string;
  homeTeam: Team; awayTeam: Team; reason: string;
  menu: { choices: BonusChoice[]; publishedAt: string; revision?: number } | null;
}
interface Change {
  at: string; actor: number;
  details: { gameweek: number; home: string; away: string; before: BonusChoice[]; after: BonusChoice[] };
}

@Component({
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './bonus-menus.component.html',
  styleUrls: ['./bonus-menus.component.scss']
})
export class BonusMenusComponent implements OnInit {
  private url = environment.apiUrl + '/admin/bonus-menus';
  private attempt = 0;
  rows: Match[] = [];
  history: Change[] = [];
  selected?: Match;
  preview?: BonusChoice[];
  week = 0;
  filter = 'All fixtures';
  log = false;
  detail = false;
  busy = false;
  message = '';
  label = bonusLabel;

  constructor(private http: HttpClient) {}
  ngOnInit() { void this.load(); }

  get weeks() { return [...new Set(this.rows.map(r => r.gameweek))]; }
  get round() { return this.rows.filter(r => r.gameweek === this.week); }
  get editable() { return this.round.filter(r => !r.reason); }
  get visible() {
    return this.round.filter(r => this.filter === 'Editable' ? !r.reason :
      this.filter === 'Protected' ? !!r.reason : this.filter === 'Changed' ? r.menu?.revision : true);
  }

  select(match?: Match, detail = false) {
    this.selected = match;
    this.preview = undefined;
    this.detail = detail;
    this.message = '';
  }

  async load(message = '') {
    this.busy = true;
    this.preview = undefined;
    try {
      const data = await firstValueFrom(this.http.get<{rows: Match[]; history: Change[]}>(this.url));
      this.rows = data.rows;
      this.history = data.history;
      if (!this.weeks.includes(this.week)) this.week = this.rows.find(r => !r.reason)?.gameweek ??
        this.rows.find(r => r.reason === 'Pending')?.gameweek ?? this.weeks[this.weeks.length - 1] ?? 19;
      const previous = this.visible.find(r => r.id === this.selected?.id);
      this.select(previous ?? this.visible.find(r => !r.reason) ?? this.visible[0], !!previous && this.detail);
      this.message = message;
    } catch {
      this.select();
      this.rows = [];
      this.history = [];
      this.message = 'Could not load menus. Refresh to retry.';
    } finally {
      this.busy = false;
    }
  }

  async change(publish = false) {
    const f = this.selected;
    if (this.busy || !f?.menu || f.reason || (publish && !this.preview)) return;
    this.busy = true;
    this.message = '';
    if (!publish) this.attempt = this.attempt % 8 + 1;
    try {
      const response = await firstValueFrom(this.http.post<{choices?: BonusChoice[]}>(
        this.url + '/' + f.id + (publish ? '/publish' : '/preview'),
        {gameweek: f.gameweek, publishedAt: f.menu.publishedAt, attempt: this.attempt,
          choices: publish ? this.preview : undefined}));
      if (publish) await this.load('Published for everyone. The change is in the audit log.');
      else this.preview = response.choices;
    } catch (err) {
      const error = err as HttpErrorResponse;
      const message = error.error?.message || 'Request interrupted. Refresh to check the current menu.';
      if (publish || error.status === 409) await this.load(message);
      else this.message = message;
    } finally {
      this.busy = false;
    }
  }
}

import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, ElementRef, OnInit, ViewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { environment } from 'src/environments/environment';
import { TeamService } from '../../services/team.service';
import { ToastService } from '../../services/toast.service';
import { Team } from '../../models/team.model';

type Club = { provider: {externalId: number}; id?: number; name: string; logo?: string };
interface Match {
  key: string;
  kickoff: string;
  gameweek: number;
  home: Club;
  away: Club;
  fixtureId?: number;
  state: 'available' | 'existing' | 'unavailable' | 'unmapped' | 'created' | 'changed' | 'failed';
}
type Result = { key: string; outcome: Match['state']; fixtureId?: number };

function localDate(offset: number) {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
}

@Component({
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './fixture-import.component.html',
  styleUrls: ['./fixture-import.component.scss']
})
export class FixtureImportComponent implements OnInit {
  private url = environment.apiUrl + '/admin/fixture-import';
  private range: Record<string, string> = {};
  competition = 'PL';
  competitions = [{ code: 'PL', name: 'Premier League' }];
  weeks: number[] = [];
  target = 0;
  get competitionName() {
    return this.competitions.find(c => c.code === this.competition)?.name ?? this.competition;
  }
  get filterTeams() {
    if (this.competition === 'PL') return this.teams;
    const clubs = new Map<number, {id: number; name: string}>();
    for (const row of this.rows) {
      for (const club of [row.home, row.away]) {
        const id = club.id ?? -club.provider.externalId;
        clubs.set(id, { id, name: club.name });
      }
    }
    return [...clubs.values()].sort((a, b) => a.name.localeCompare(b.name));
  }

  changeCompetition() {
    this.home = this.away = this.target = 0;
    this.clearDatesResult();
  }
  from = localDate(0);
  to = localDate(6);
  home = 0;
  away = 0;
  teams: Team[] = [];
  rows: Match[] = [];
  selection = new Set<string>();
  busy = false;
  searched = false;
  reviewing = false;
  error = '';
  labels = {
    existing: 'Already added', created: 'Imported', unavailable: 'Unavailable',
    unmapped: 'Team mapping needed', changed: 'Changed · Search again',
    failed: 'Failed · Search again', available: 'Available'
  };

  constructor(private http: HttpClient, private teamsApi: TeamService, private toast: ToastService) {}

  ngOnInit() {
    this.http.get<{ competitions: {code: string; name: string}[]; gameweeks: number[] }>(this.url + '/options')
      .subscribe({
        next: result => {
          // Keep the initial PL option mounted while the provider list arrives.
          this.competitions = [
            this.competitions[0],
            ...result.competitions.filter(item => item.code !== 'PL')
          ];
          this.weeks = result.gameweeks;
        },
        error: () => this.toast.error('Couldn’t load additional competitions. Try refreshing.')
      });
    this.teamsApi.getAllTeams().subscribe({
      next: result => this.teams = result.data,
      error: () => this.toast.error('Team filters unavailable. You can still search by date.')
    });
  }

  get visible() {
    return this.rows.filter(row => (!this.home || this.home === (row.home.id ?? -row.home.provider.externalId)) &&
      (!this.away || this.away === (row.away.id ?? -row.away.provider.externalId)) && (!this.reviewing || this.selection.has(row.key)));
  }

  get available() { return this.visible.filter(row => row.state === 'available'); }

  clearDatesResult() {
    this.selection.clear();
    this.rows = [];
    if (this.competition !== 'PL') this.home = this.away = 0;
    this.searched = false;
    this.error = '';
  }

  @ViewChild('results') results?: ElementRef<HTMLElement>;

  private showResults() {
    requestAnimationFrame(() => {
      const region = this.results?.nativeElement;
      if (region && region.getBoundingClientRect().top > window.innerHeight - 200) {
        region.focus({preventScroll:true});
        region.scrollIntoView({block:'start'});
      }
    });
  }

  search() {
    if (this.busy) return;
    this.clearDatesResult();
    if (!this.from || !this.to || this.from > this.to ||
        Date.parse(this.to) - Date.parse(this.from) >= 31 * 86400000) {
      this.error = 'Choose a date range of 1 to 31 days.';
      return;
    }
    const end = new Date(this.to + 'T00:00:00');
    end.setDate(end.getDate() + 1);
    if (this.competition !== 'PL' && !this.target) {
      this.error = 'Select an existing gameweek for these matches.';
      return;
    }
    this.range = { competition: this.competition, from: new Date(this.from + 'T00:00:00').toISOString(), until: end.toISOString() };
    if (this.competition !== 'PL') this.range['gameweek'] = String(this.target);
    this.busy = true;
    this.http.get<{ data: Match[] }>(this.url, { params: this.range })
      .pipe(finalize(() => this.busy = false)).subscribe({
        next: result => { this.rows = result.data; this.searched = true; this.showResults(); },
        error: err => { this.error = err.error?.message || 'Search failed. Please try again.'; this.showResults(); }
      });
  }

  toggle(key: string) {
    if (!this.selection.delete(key)) this.selection.add(key);
  }

  toggleAll() {
    const available = this.available;
    this.selection = new Set(this.selection.size === available.length ? [] : available.map(row => row.key));
  }

  confirm() {
    if (this.busy || !this.reviewing || !this.selection.size) return;
    this.busy = true;
    this.error = '';
    this.http.post<{ data: Result[] }>(this.url, { ...this.range, keys: [...this.selection] })
      .pipe(finalize(() => this.busy = false)).subscribe({
        next: ({ data }) => {
          for (const result of data) {
            const row = this.rows.find(r => r.key === result.key);
            if (row) { row.state = result.outcome; row.fixtureId = result.fixtureId; }
          }
          const added = data.filter(r => r.outcome === 'created').length;
          const message = 'Imported ' + added + ' of ' + data.length + ' selected.';
          if (added === data.length) this.toast.success(message);
          else this.toast.error(message + ' Check the match statuses.');
          this.selection.clear();
          this.reviewing = false;
        },
        error: err => {
          this.error = err.error?.message || 'Couldn’t confirm the import. Search again to check the fixtures.';
          this.toast.error(this.error);
        }
      });
  }
}

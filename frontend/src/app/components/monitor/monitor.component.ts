import { Component, OnInit } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { environment } from 'src/environments/environment';

interface Incident {
  source: string; action: string; page?: string; status?: number;
  count: number; users: number; latest: string; requestId: string;
}

@Component({
  standalone: true,
  imports: [CommonModule, RouterLink],
  template: `
    <section class="match-page">
      <a class="back-link" routerLink="/admin">← Admin</a>
      <header class="pitch">
        <div class="pitch-line">
          <h1>Error monitoring</h1>
          <button class="btn btn-secondary" [disabled]="busy" (click)="load()">Refresh</button>
        </div>
        <p role="status" *ngIf="!busy && !error">API and database reachable at {{ checked | date:'HH:mm:ss' }} · Server uptime {{ uptime }}</p>
      </header>
      <div class="pitch-line">
        <strong *ngIf="!busy && !error">{{ total }} {{ total === 1 ? 'error' : 'errors' }}</strong>
        <select class="form-control" aria-label="Time range" [disabled]="busy" (change)="period = $any($event.target).value; load()">
          <option value="1">Last hour</option><option value="24" selected>Last 24 hours</option><option value="168">Last 7 days</option>
        </select>
      </div>
      <p *ngIf="busy" role="status">Checking services…</p>
      <p *ngIf="error" role="alert">Monitoring unavailable. Check the server logs and try again.</p>
      <p *ngIf="!busy && !error && !rows.length">No errors recorded during this period.</p>
      <a class="card incident" *ngFor="let row of rows" routerLink="/admin/audit-logs" [queryParams]="{requestId: row.requestId}">
        <strong>{{ row.action }} {{ row.page ? ' · ' + row.page : '' }}</strong>
        <b>{{ row.count }}×</b>
        <span>{{ row.source | uppercase }} {{ row.source === 'api' ? row.status : '' }} · {{ row.users }} signed-in {{ row.users === 1 ? 'user' : 'users' }}</span>
        <span>Latest {{ row.latest | date:'MMM d, HH:mm' }} →</span>
      </a>
      <p>Open a group to see its latest request. Includes server errors, failed syncs and signed-in browser reports. Check hosting logs for outages.</p>
    </section>`,
  styles: [`
    select { width:auto; height:var(--touch-target); margin-left:auto; }
    p,span { font-size:var(--text-sm); color:var(--text-secondary); }
    .incident { display:grid; grid-template-columns:1fr auto; gap:.5rem; padding:1rem; margin:.75rem 0; color:inherit; text-decoration:none; overflow-wrap:anywhere; }
    .incident:hover {border-color:var(--primary-color)}
    b { justify-self:end; color:var(--error-color); }
    @media(max-width:540px){span{grid-column:span 2}}
  `]
})
export class MonitorComponent implements OnInit {
  period = '24';
  busy = false;
  error = false;
  rows: Incident[] = [];
  checked = '';
  uptime = '';
  get total() { return this.rows.reduce((n, row) => n + row.count, 0); }
  constructor(private http: HttpClient) {}
  ngOnInit() { this.load(); }
  load() {
    this.busy = true;
    this.error = false;
    this.rows = [];
    this.http.get<{data: Incident[], checkedAt: string, uptime: number}>(
      environment.apiUrl + '/admin/errors', {params: {period: this.period}}
    ).pipe(finalize(() => this.busy = false)).subscribe({
      next: result => {
        this.checked = result.checkedAt;
        this.rows = result.data;
        this.uptime = Math.floor(result.uptime / 3600) + 'h ' + Math.floor(result.uptime % 3600 / 60) + 'm';
      },
      error: () => this.error = true
    });
  }
}

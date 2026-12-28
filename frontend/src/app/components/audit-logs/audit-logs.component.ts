import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { environment } from 'src/environments/environment';

import { BonusChoice } from '../../models/fixture.model';
import { bonusLabel } from '../../models/bonus-label';

interface AuditEvent {
  id: string;
  occurredAt: string;
  source: string;
  actorId: number | null;
  requestId: string;
  action: string;
  outcome: string;
  status: number | null;
  durationMs: number | null;
  details: Record<string, string | number | boolean | BonusChoice[]>;
}

@Component({
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './audit-logs.component.html',
  styleUrls: ['./audit-logs.component.scss']
})
export class AuditLogsComponent implements OnInit {
  detail(row: AuditEvent, value: AuditEvent['details'][string]) {
    if (!Array.isArray(value)) return value;
    const match = {homeTeam:{name:String(row.details['home'])}, awayTeam:{name:String(row.details['away'])}};
    return value.map(choice => '+' + choice.points + ' ' + bonusLabel(choice, match)).join(' · ');
  }

  rows: AuditEvent[] = [];
  filters = this.emptyFilters();
  private applied: Record<string, string> = {};
  next: string | null = null;
  busy = false;
  filtersOpen = false;
  get filterCount() { return Object.keys(this.applied).length; }
  error = '';

  constructor(private http: HttpClient, private route: ActivatedRoute) {}

  ngOnInit() {
    this.filters.requestId = this.route.snapshot.queryParamMap.get('requestId') ?? '';
    this.load();
  }

  emptyFilters() {
    return { action: '', actor: '', requestId: '', outcome: '', since: '', until: '' };
  }

  trace(requestId: string) {
    this.filters = { ...this.emptyFilters(), requestId };
    this.load();
  }

  load(more = false) {
    if (this.busy) return;
    this.error = '';
    if (!more) {
      this.rows = [];
      this.next = null;
      this.applied = {};
      const { since, until, actor, requestId } = this.filters;
      if (actor.trim() && (!/^[1-9]\d*$/.test(actor.trim()) || Number(actor) > 2147483647)) {
        this.error = 'Enter a positive numeric user ID.';
        return;
      }
      if (requestId.trim() && !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(requestId.trim())) {
        this.error = 'Copy the full request ID from an audit event.';
        return;
      }
      if (since && until && since >= until) {
        this.error = 'Choose an end time after the start time.';
        return;
      }
      for (const [key, value] of Object.entries(this.filters)) {
        if (value.trim()) this.applied[key] = key === 'since' || key === 'until'
          ? new Date(value).toISOString() : value.trim();
      }
    }
    const params = { ...this.applied };
    if (more && this.next) params['before'] = this.next;
    this.busy = true;
    this.http.get<{data: AuditEvent[], next: string | null}>(
      environment.apiUrl + '/admin/audit-logs', { params }
    ).pipe(finalize(() => this.busy = false)).subscribe({
      next: page => {
        this.rows = this.rows.concat(page.data);
        this.next = page.next;
        if (!more) this.filtersOpen = false;
      },
      error: err => this.error = err.status === 400
        ? 'Check the action, numeric user ID and request ID.'
        : 'Couldn’t load the audit logs. Please try again.'
    });
  }
}

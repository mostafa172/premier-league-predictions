import { Injectable } from '@angular/core';
import { environment } from 'src/environments/environment';
import { AuthService } from './auth.service';

type Action = 'error.runtime' | 'error.type' | 'error.range' | 'error.network' |
  'theme.dark' | 'theme.light' | 'auth.logout' | 'leagues.code_copied' |
  'leagues.copy_failed' | 'predictions.history_opened' | 'predictions.rules_opened';

@Injectable({ providedIn: 'root' })
export class ActivityService {
  constructor(private auth: AuthService) {}

  // Keep background reporting independent of global loading and logout interceptors.
  async report(action: Action, gameweek?: number, fixtureId?: number): Promise<void> {
    try {
      if (!this.auth.isAuthenticated()) return;
      await fetch(environment.apiUrl + '/activity', {
        method: 'POST', keepalive: true,
        headers: { Authorization: 'Bearer ' + this.auth.getToken(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, gameweek, fixtureId,
          page: action.startsWith('error.') ? location.pathname.split('/')[1] : undefined })
      });
    } catch {
      // A network or storage failure must not interrupt the action.
    }
  }
}

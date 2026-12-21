import { ErrorHandler, Injectable, Injector } from '@angular/core';
import { ActivityService } from './activity.service';

@Injectable()
export class ErrorMonitor extends ErrorHandler {
  private last = new Map<string, number>();
  constructor(private injector: Injector) { super(); }

  override handleError(error: unknown) {
    super.handleError(error);
    this.report(error instanceof TypeError ? 'error.type' :
      error instanceof RangeError ? 'error.range' : 'error.runtime');
  }

  report(action: 'error.type' | 'error.range' | 'error.runtime' | 'error.network') {
    try {
      const now = Date.now();
      if (now - (this.last.get(action) ?? 0) < 30000) return;
      this.last.set(action, now);
      void this.injector.get(ActivityService).report(action);
    } catch {
      // Reporting must not trigger another error during startup.
    }
  }
}

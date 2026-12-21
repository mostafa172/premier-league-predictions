import { Injector } from '@angular/core';
import { ActivityService } from './activity.service';
import { ErrorMonitor } from './error-monitor.service';

describe('ErrorMonitor', () => {
  it('limits repeated reports and excludes exception text', () => {
    const report = jasmine.createSpy('report');
    const monitor = new ErrorMonitor(Injector.create({
      providers: [{provide: ActivityService, useValue: { report }}]
    }));
    spyOn(console, 'error');
    monitor.handleError(new TypeError('private'));
    monitor.handleError(new TypeError('private'));
    monitor.report('error.network');
    expect(report.calls.allArgs()).toEqual([['error.type'], ['error.network']]);
  });
});

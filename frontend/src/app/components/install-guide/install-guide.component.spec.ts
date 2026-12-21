import { TestBed } from '@angular/core/testing';
import { InstallGuideComponent } from './install-guide.component';

describe('Home Screen guide', () => {
  function guide() {
    const fixture = TestBed.createComponent(InstallGuideComponent);
    fixture.detectChanges();
    return fixture.componentInstance;
  }

  it('shows the invitation once per browser after sign-in and keeps help available', () => {
    const storage = new Map<string, string>();
    spyOn(Storage.prototype, 'getItem').and.callFake(key => storage.get(key) ?? null);
    spyOn(Storage.prototype, 'setItem').and.callFake((key, value) => { storage.set(key, value); });
    const first = guide();
    first.available = true;
    first.signedIn = false;
    expect(first.showTip).toBeFalse();
    first.signedIn = true;
    expect(first.showTip).toBeTrue();
    const returning = guide();
    returning.available = true;
    returning.signedIn = true;
    expect(returning.showTip).toBeFalse();
    returning.open();
    expect(returning.sheet.nativeElement.open).toBeTrue();
    returning.sheet.nativeElement.close();
  });

  it('hides install controls in standalone mode', () => {
    spyOn(window, 'matchMedia').and.returnValue({ matches: true } as MediaQueryList);
    const app = guide();
    app.signedIn = true;
    expect(app.available).toBeFalse();
    expect(app.showTip).toBeFalse();
  });

  it('opens the browser prompt only on request and consumes it once', async () => {
    const app = guide();
    app.available = true;
    const prompt = jasmine.createSpy('prompt').and.resolveTo();
    const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
      prompt, userChoice: Promise.resolve({outcome: 'dismissed'})
    });
    app.capture(event);
    expect(event.defaultPrevented).toBeTrue();
    expect(prompt).not.toHaveBeenCalled();
    await app.install();
    await app.install();
    expect(prompt).toHaveBeenCalledTimes(1);
    expect(app.available).toBeTrue();
    app.installed();
    expect(app.available).toBeFalse();
  });
});

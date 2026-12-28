import { ProfileComponent } from './components/profile/profile.component';
import { PredictionService } from "./services/prediction.service";
import { FixtureService } from "./services/fixture.service";
import { By } from "@angular/platform-browser";
import { PredictionsComponent } from "./components/predictions/predictions.component";
import { EventEmitter } from "@angular/core";
import { RulebookComponent } from "./components/rulebook/rulebook.component";
import { Gw19WelcomeComponent } from "./components/gw19-welcome/gw19-welcome.component";
import { TestBed } from "@angular/core/testing";
import { RouterTestingModule } from "@angular/router/testing";
import { of } from "rxjs";
import { AppComponent } from "./app.component";
import { InstallGuideComponent } from "./components/install-guide/install-guide.component";
import { LoadingComponent } from "./components/loading/loading.component";
import { AuthService } from "./services/auth.service";

describe("App header and navigation", () => {
  const root = document.documentElement;
  const originalTheme = root.dataset["theme"];

  beforeEach(() => {
    TestBed.configureTestingModule({
      declarations: [AppComponent, LoadingComponent],
      imports: [ProfileComponent,RouterTestingModule, InstallGuideComponent, RulebookComponent, Gw19WelcomeComponent],
      providers: [{provide: PredictionService, useValue: {profile:()=>of({data:{picks:[],history:[]}})}}, {
        provide: FixtureService,
        useValue: { getClosestActiveGameweek: () => of({ data: {gameweek: 18} }) },
      }, {
        provide: AuthService,
        useValue: {
          getCurrentUser: () => null,
          isAuthenticated: () => false,
          currentUser$: of(null),
        },
      }],
    });
  });

  afterEach(() => {
    if (originalTheme) root.dataset["theme"] = originalTheme;
    else root.removeAttribute("data-theme");
  });

  for (const isAdmin of [false, true]) {
    it(`centers Predictions and provides account access for ${isAdmin ? "admins" : "players"}`, () => {
      const fixture = TestBed.createComponent(AppComponent);
      fixture.detectChanges();
      fixture.componentInstance.isLoggedIn = true;
      fixture.componentInstance.currentUser = { username: "Alex", isAdmin };
      fixture.detectChanges();
      const app: HTMLElement = fixture.nativeElement;
      expect(Array.from(app.querySelectorAll(".bar-tabs span"), tab => tab.textContent?.trim()))
        .toEqual(["Fixtures", "Standings", "Predictions", "Leagues", isAdmin ? "Admin" : "Account"]);
      app.querySelector<HTMLButtonElement>(isAdmin ? ".profile-menu" : ".account-tab")!.click();
      expect(app.querySelector<HTMLDialogElement>(".account-sheet")!.open).toBeTrue();
    });
  }

  it("keeps Rules between installation help and theme and opens it from Account", () => {
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    const app = fixture.componentInstance;
    app.isLoggedIn = true;
    app.currentUser = { id: 7, username: "Alex", isAdmin: true };
    const install = fixture.debugElement.query(By.directive(InstallGuideComponent)).componentInstance;
    install.available = true;
    fixture.detectChanges();
    const bar = fixture.nativeElement.querySelector(".nav-user") as HTMLElement;
    const order = () => Array.from(bar.children, el => el.className).slice(0, install.available ? 4 : 3);
    expect(order()).toEqual(["install-help", "rulebook-toggle", "theme-toggle", "profile-menu"]);
    install.available = false;
    fixture.detectChanges();
    expect(order()).toEqual(["rulebook-toggle", "theme-toggle", "profile-menu"]);
    const rules = fixture.debugElement.query(By.directive(RulebookComponent)).componentInstance;
    spyOn(rules, "open");
    bar.querySelector<HTMLButtonElement>(".profile-menu")!.click();
    fixture.nativeElement.querySelector(".account-sheet .btn").click();
    expect(fixture.nativeElement.querySelector(".account-sheet").open).toBeFalse();
    expect(rules.open).toHaveBeenCalledWith(18);
  });

  it("waits for GW19 availability and stops listening after leaving Predictions", () => {
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    const app = fixture.componentInstance;
    app.currentUser = {id: 22};
    app.isLoggedIn = true;
    const page = Object.assign(Object.create(PredictionsComponent.prototype), {
      sharePicks: new EventEmitter<number>(), weekReady: new EventEmitter(), gameweek: 19,
    });
    const welcome = fixture.debugElement.query(By.directive(Gw19WelcomeComponent)).componentInstance;
    spyOn(welcome, "open");
    app.pageChanged(page);
    page.weekReady.emit({activeWeek: 18, published: false});
    expect(welcome.open).not.toHaveBeenCalled();
    page.weekReady.emit({activeWeek: 19, published: true});
    expect(welcome.open).toHaveBeenCalledOnceWith(22);
    app.pageChanged(null);
    page.weekReady.emit({activeWeek: 20, published: true});
    expect(welcome.open).toHaveBeenCalledTimes(1);
  });

  it("uses the initial palette and saves an explicit choice", () => {
    root.dataset["theme"] = "dark";
    const save = spyOn(Storage.prototype, "setItem");
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    const button: HTMLButtonElement = fixture.nativeElement.querySelector(".theme-toggle");
    expect(button.getAttribute("aria-label")).toBe("Switch to light mode");
    expect(button.querySelector("svg circle")).toBeTruthy();
    button.click();
    fixture.detectChanges();
    expect(root.dataset["theme"]).toBe("light");
    expect(save).toHaveBeenCalledWith("pl-theme", "light");
    expect(button.getAttribute("aria-label")).toBe("Switch to dark mode");
    expect(button.querySelector(".fa-moon")).toBeTruthy();
  });

  it("still switches when the browser blocks persistence", () => {
    root.dataset["theme"] = "light";
    spyOn(Storage.prototype, "setItem").and.throwError("Storage unavailable");
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    fixture.nativeElement.querySelector(".theme-toggle").click();
    expect(root.dataset["theme"]).toBe("dark");
  });
});

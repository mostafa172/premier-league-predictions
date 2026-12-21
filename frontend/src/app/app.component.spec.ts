import { TestBed } from "@angular/core/testing";
import { RouterTestingModule } from "@angular/router/testing";
import { of } from "rxjs";
import { AppComponent } from "./app.component";
import { InstallGuideComponent } from "./components/install-guide/install-guide.component";
import { LoadingComponent } from "./components/loading/loading.component";
import { AuthService } from "./services/auth.service";

describe("Header theme switch", () => {
  const root = document.documentElement;
  const originalTheme = root.dataset["theme"];

  beforeEach(() => {
    TestBed.configureTestingModule({
      declarations: [AppComponent, LoadingComponent],
      imports: [RouterTestingModule, InstallGuideComponent],
      providers: [{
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

  it("uses the initial palette and saves an explicit choice", () => {
    root.dataset["theme"] = "dark";
    const save = spyOn(Storage.prototype, "setItem");
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    const button: HTMLButtonElement = fixture.nativeElement.querySelector(".theme-toggle");
    expect(button.getAttribute("aria-label")).toBe("Switch to light mode");
    expect(button.querySelector(".fa-sun")).toBeTruthy();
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

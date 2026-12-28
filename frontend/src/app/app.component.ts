import { FixtureService } from "./services/fixture.service";
import { LeaderboardComponent } from "./components/leaderboard/leaderboard.component";
import { RulebookComponent } from "./components/rulebook/rulebook.component";
import { Gw19WelcomeComponent } from "./components/gw19-welcome/gw19-welcome.component";
import { PredictionsComponent } from "./components/predictions/predictions.component";
import { FixturesComponent } from "./components/fixtures/fixtures.component";
import { ActivityService } from "./services/activity.service";
/* filepath: frontend/src/app/app.component.ts */
import { AfterViewInit, Component, ElementRef, NgZone, OnInit, OnDestroy, ViewChild } from "@angular/core";
import { AuthService } from "./services/auth.service";
import { LoadingService } from "./services/loading.service";
import { ToastService } from "./services/toast.service";
import { Subscription } from "rxjs";

@Component({
  selector: "app-root",
  templateUrl: "./app.component.html",
  styleUrls: ["./app.component.scss"],
})
export class AppComponent implements OnInit, AfterViewInit, OnDestroy {
  title = "premier-league-predictions";
  isLoggedIn = false;
  currentUser: any = null;
  isLoading = false;
  darkMode = document.documentElement.dataset["theme"] === "dark";
  private subscriptions: Subscription[] = [];

  constructor(
    private zone: NgZone,
    private activity: ActivityService,
    readonly toast: ToastService,
    private authService: AuthService,
    private loadingService: LoadingService,
    private fixtures: FixtureService
  ) {}

  ngOnInit(): void {
    // Initialize auth state from storage first
    this.currentUser = this.authService.getCurrentUser();
    this.isLoggedIn = this.authService.isAuthenticated();

    console.log("🚀 App initialized with auth state:", {
      isLoggedIn: this.isLoggedIn,
      user: this.currentUser?.username,
    });

    // Subscribe to loading state
    const loadingSub = this.loadingService.loading$.subscribe(
      (loading: boolean) => {
        this.isLoading = loading;
      }
    );
    this.subscriptions.push(loadingSub);

    // Subscribe to auth changes
    const authSub = this.authService.currentUser$.subscribe((user) => {
      this.currentUser = user;
      this.isLoggedIn = !!user;
      console.log("🔄 Auth state changed:", {
        isLoggedIn: this.isLoggedIn,
        user: user?.username,
      });
    });
    this.subscriptions.push(authSub);

    // Only validate token if we think we're logged in
    if (this.isLoggedIn) {
      console.log("🔍 Validating stored token...");
      this.validateToken();
    }
  }

  @ViewChild(RulebookComponent) private rules!: RulebookComponent;
  @ViewChild(Gw19WelcomeComponent) private welcome!: Gw19WelcomeComponent;
  private page: unknown;
  private rulesLookup?: Subscription;
  @ViewChild('profile') private profile!: ElementRef<HTMLDialogElement>;
  shareWeek?: number;
  private sharePicks?: Subscription;
  private weekReady?: Subscription;
  private activeWeek?: number;

  async closeProfile() {
    const sheet = this.profile.nativeElement;
    if (!sheet.open || sheet.classList.contains('leaving')) return;
    sheet.classList.add('leaving');
    const animations = sheet.getAnimations();
    if (animations.length) await Promise.allSettled(animations.map(a => a.finished));
    sheet.close();
    sheet.classList.remove('leaving');
  }

  pageChanged(page: unknown) {
    this.sharePicks?.unsubscribe();
    this.weekReady?.unsubscribe();
    this.rulesLookup?.unsubscribe();
    this.page = page;
    if (!(page instanceof PredictionsComponent)) return;
    this.sharePicks = page.sharePicks.subscribe(week => {
      this.shareWeek = week;
      this.profile.nativeElement.showModal();
    });
    this.weekReady = page.weekReady.subscribe(({ activeWeek, published }) => {
      this.activeWeek = activeWeek;
      if (this.currentUser?.id && page.gameweek >= 19 && (published || (activeWeek ?? 0) >= 19)
          && !document.querySelector('dialog[open]')) {
        this.welcome.open(this.currentUser.id);
      }
    });
  }

  openCalculator(example: {home: number; away: number; bonus: 0 | 1 | 2 | 3; secondBonus?: 1 | 2 | 3}) {
    this.rules.calculate(example);
    void this.activity.report("predictions.rules_opened", 19);
  }

  openRules() {
    const week = this.page instanceof PredictionsComponent || this.page instanceof FixturesComponent
      ? this.page.gameweek
      : this.page instanceof LeaderboardComponent && this.page.weekly
        ? this.page.selectedWeek?.gameweek : this.activeWeek;
    if (week) return this.showRules(week);
    // A direct link to a non-fixture page may have no gameweek context yet.
    if (this.rulesLookup && !this.rulesLookup.closed) return;
    this.rulesLookup = this.fixtures.getClosestActiveGameweek().subscribe({
      next: result => {
        this.activeWeek = Number(result.data?.gameweek) || undefined;
        this.showRules(this.activeWeek ?? 19);
      },
      error: () => this.showRules(19),
    });
  }

  showRules(week: number) {
    if (!this.isLoggedIn || document.querySelector("dialog[open]")) return;
    this.rules.open(week);
    void this.activity.report("predictions.rules_opened", week);
  }

  @ViewChild("content") private content!: ElementRef<HTMLElement>;
  private readonly fadeHeader = () => {
    const content = this.content.nativeElement;
    // Match the pitch gradient's 85% fade over its 10rem height.
    const offset = Math.max(0, content.scrollTop);
    const intensity = Math.max(0, 1 - offset / 136);
    content.parentElement?.style.setProperty("--pitch-intensity", intensity * 100 + "%");
    content.style.setProperty("--edge-fade", Math.min(18, offset / 4) + "px");
  };

  ngAfterViewInit(): void {
    this.zone.runOutsideAngular(() => {
      this.content.nativeElement.addEventListener("scroll", this.fadeHeader, { passive: true });
    });
  }

  ngOnDestroy(): void {
    this.content.nativeElement.removeEventListener("scroll", this.fadeHeader);
    this.rulesLookup?.unsubscribe();
    this.sharePicks?.unsubscribe();
    this.weekReady?.unsubscribe();
    this.subscriptions.forEach((sub) => sub.unsubscribe());
  }

  private validateToken(): void {
    this.authService.checkTokenValidity().subscribe({
      next: (response: any) => {
        if (!response.success) {
          console.log("❌ Token validation failed, logging out");
          this.authService.logout();
        } else {
          console.log("✅ Token validation successful");
        }
      },
      error: () => {
        console.log("❌ Token validation error, logging out");
        this.authService.logout();
      },
    });
  }

  toggleTheme(): void {
    this.darkMode = !this.darkMode;
    const theme = this.darkMode ? "dark" : "light";
    void this.activity.report(this.darkMode ? "theme.dark" : "theme.light");
    document.documentElement.dataset["theme"] = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", this.darkMode ? "#101416" : "#f4f7f8");
    try {
      localStorage.setItem("pl-theme", theme);
    } catch {
      // Keep the selection for this page even if persistence is blocked.
    }
  }

  logout(): void {
    void this.activity.report("auth.logout");
    this.authService.logout();
  }

  get isAdmin(): boolean {
    return (
      this.currentUser?.role === "admin" || this.currentUser?.isAdmin || false
    );
  }

  get initials(): string {
    const words = this.currentUser?.username?.trim().split(/[\s._-]+/) ?? [];
    if (words.length < 2) return words[0]?.slice(0, 2).toUpperCase() || "?";
    return (words[0][0] + words[words.length - 1][0]).toUpperCase();
  }
}

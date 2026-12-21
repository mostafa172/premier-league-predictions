import { ActivityService } from "./services/activity.service";
/* filepath: frontend/src/app/app.component.ts */
import { Component, OnInit, OnDestroy } from "@angular/core";
import { AuthService } from "./services/auth.service";
import { LoadingService } from "./services/loading.service";
import { ToastService } from "./services/toast.service";
import { Subscription } from "rxjs";

@Component({
  selector: "app-root",
  templateUrl: "./app.component.html",
  styleUrls: ["./app.component.scss"],
})
export class AppComponent implements OnInit, OnDestroy {
  title = "premier-league-predictions";
  isLoggedIn = false;
  currentUser: any = null;
  isLoading = false;
  darkMode = document.documentElement.dataset["theme"] === "dark";
  private subscriptions: Subscription[] = [];

  constructor(
    private activity: ActivityService,
    readonly toast: ToastService,
    private authService: AuthService,
    private loadingService: LoadingService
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

  ngOnDestroy(): void {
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

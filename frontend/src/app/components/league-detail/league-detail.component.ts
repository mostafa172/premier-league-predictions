import { Component, OnInit, OnDestroy } from "@angular/core";
import { ActivatedRoute, Router } from "@angular/router";
import { Subscription } from "rxjs";
import { LeagueService } from "../../services/league.service";
import { LeagueDetails } from "../../models/league.model";
import { AuthService } from "../../services/auth.service";
import { ToastService } from "../../services/toast.service";

@Component({
  selector: "app-league-detail",
  templateUrl: "./league-detail.component.html",
  styleUrls: ["./league-detail.component.scss"],
})
export class LeagueDetailComponent implements OnInit, OnDestroy {
  leagueId: number | null = null;
  leagueDetails: LeagueDetails | null = null;
  loading = false;
  error = "";
  showLeaveModal = false;
  showDeleteModal = false;

  currentUserId: number | null = null;

  private subscriptions: Subscription[] = [];

  constructor(
    private toast: ToastService,
    private route: ActivatedRoute,
    private router: Router,
    readonly leagueService: LeagueService,
    private authService: AuthService
  ) {}

  ngOnInit(): void {
    // Get current user ID
    const currentUser = this.authService.getCurrentUser();
    this.currentUserId = currentUser?.id || null;

    this.route.params.subscribe((params) => {
      this.leagueId = parseInt(params["id"]);
      if (this.leagueId) {
        this.loadLeagueDetails();
      }
    });
  }

  ngOnDestroy(): void {
    this.subscriptions.forEach((sub) => sub.unsubscribe());
  }

  loadLeagueDetails(): void {
    if (!this.leagueId) return;

    this.loading = true;
    this.error = "";

    const sub = this.leagueService.getLeagueDetails(this.leagueId).subscribe({
      next: (response) => {
        if (response.success) {
          this.leagueDetails = response.data;
        } else {
          this.error = response.message || "Failed to load league details";
        }
        this.loading = false;
      },
      error: (error) => {
        console.error("Error loading league details:", error);
        this.error = "Error loading league details";
        this.loading = false;
      },
    });

    this.subscriptions.push(sub);
  }

  openLeaveModal(): void {
    this.showLeaveModal = true;
  }

  closeLeaveModal(): void {
    this.showLeaveModal = false;
  }

  leaveLeague(): void {
    if (!this.leagueId) return;

    this.loading = true;
    this.error = "";

    const sub = this.leagueService.leaveLeague(this.leagueId).subscribe({
      next: (response) => {
        if (response.success) {
          this.closeLeaveModal();
          this.toast.success("Left the league");
          this.router.navigate(["/leagues"]);
        } else {
          this.toast.error("Couldn’t leave the league. Try again.");
        }
        this.loading = false;
      },
      error: (error) => {
        console.error("Error leaving league:", error);
        this.toast.error("Couldn’t leave the league. Try again.");
        this.loading = false;
      },
    });

    this.subscriptions.push(sub);
  }

  deleteLeague(): void {
    if (!this.leagueId) return;

    this.loading = true;
    this.error = "";

    const sub = this.leagueService.deleteLeague(this.leagueId).subscribe({
      next: (response) => {
        if (response.success) {
          this.closeDeleteModal();
          this.toast.success("League deleted");
          this.router.navigate(["/leagues"]);
        } else {
          this.toast.error("Couldn’t delete the league. Try again.");
        }
        this.loading = false;
      },
      error: (error) => {
        console.error("Error deleting league:", error);
        this.toast.error("Couldn’t delete the league. Try again.");
        this.loading = false;
      },
    });

    this.subscriptions.push(sub);
  }

  openDeleteModal(): void {
    this.showDeleteModal = true;
  }

  closeDeleteModal(): void {
    this.showDeleteModal = false;
  }

  goBack(): void {
    this.router.navigate(["/leagues"]);
  }

  get isCreator(): boolean {
    // Check both the backend response and direct comparison
    if (this.leagueDetails?.league.isCreator !== undefined) {
      return this.leagueDetails.league.isCreator;
    }

    // Fallback: check if current user is the creator
    if (this.leagueDetails?.league.createdBy && this.currentUserId) {
      return this.leagueDetails.league.createdBy === this.currentUserId;
    }

    return false;
  }
}

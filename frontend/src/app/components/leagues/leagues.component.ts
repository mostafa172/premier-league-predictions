import { Component, OnInit, OnDestroy } from "@angular/core";
import { Subscription } from "rxjs";
import { LeagueService } from "../../services/league.service";
import { League, CreateLeagueRequest } from "../../models/league.model";
import { ToastService } from "../../services/toast.service";

@Component({
  selector: "app-leagues",
  templateUrl: "./leagues.component.html",
  styleUrls: ["./leagues.component.scss"],
})
export class LeaguesComponent implements OnInit, OnDestroy {
  userLeagues: League[] = [];
  loading = false;
  error = "";
  showCreateModal = false;
  showJoinModal = false;
  showSuccessModal = false;
  createdLeagueCode = "";

  // Create league form
  createLeagueForm: CreateLeagueRequest = {
    name: "",
    description: "",
  };

  // Join league form
  joinCode = "";

  private subscriptions: Subscription[] = [];

  constructor(
    readonly leagueService: LeagueService,
    private toast: ToastService
  ) {}

  ngOnInit(): void {
    this.loadData();
  }

  ngOnDestroy(): void {
    this.subscriptions.forEach((sub) => sub.unsubscribe());
  }

  loadData(): void {
    this.loading = true;
    this.error = "";

    const userLeaguesSub = this.leagueService.getUserLeagues().subscribe({
      next: (response) => {
        if (response.success) {
          this.userLeagues = response.data;
        }
        this.loading = false;
      },
      error: (error) => {
        console.error("Error loading user leagues:", error);
        this.error = "Error loading your leagues";
        this.loading = false;
      },
    });

    this.subscriptions.push(userLeaguesSub);
  }

  openCreateModal(): void {
    this.error = "";
    this.showCreateModal = true;
    this.createLeagueForm = { name: "", description: "" };
  }

  closeCreateModal(): void {
    this.error = "";
    this.showCreateModal = false;
    this.createLeagueForm = { name: "", description: "" };
  }

  openJoinModal(): void {
    this.showJoinModal = true;
    this.joinCode = "";
    this.error = ""; // Clear any previous errors
  }

  closeJoinModal(): void {
    this.showJoinModal = false;
    this.joinCode = "";
    this.error = ""; // Clear any previous errors
  }

  createLeague(): void {
    if (!this.createLeagueForm.name.trim()) {
      this.error = "League name is required";
      return;
    }

    this.loading = true;
    this.error = "";

    const sub = this.leagueService
      .createLeague({
        name: this.createLeagueForm.name.trim(),
        description: this.createLeagueForm.description?.trim() || undefined,
      })
      .subscribe({
        next: (response) => {
          if (response.success) {
            this.createdLeagueCode = response.data.joinCode;
            this.toast.success("League created");
            this.showSuccessModal = true;
            this.closeCreateModal();
            this.loadData(); // Reload data to show the new league
          } else {
            this.toast.error("Couldn’t create the league. Try again.");
          }
          this.loading = false;
        },
        error: (error) => {
          console.error("Error creating league:", error);
          this.toast.error("Couldn’t create the league. Try again.");
          this.loading = false;
        },
      });

    this.subscriptions.push(sub);
  }

  joinLeague(): void {
    if (!this.joinCode.trim()) {
      this.error = "Join code is required";
      return;
    }

    this.loading = true;
    this.error = "";

    const sub = this.leagueService
      .joinLeague(this.joinCode.trim().toUpperCase())
      .subscribe({
        next: (response) => {
          if (response.success) {
            this.toast.success(`Joined ${response.data.leagueName}`);
            this.closeJoinModal();
            this.loadData(); // Reload data to show the joined league
          } else {
            this.toast.error("Couldn’t join the league. Try again.");
          }
          this.loading = false;
        },
        error: (error) => {
          console.error("Error joining league:", error);
          if (error.status === 400 || error.status === 404) {
            this.error = error.error?.message || "Check the join code and try again.";
          } else {
            this.toast.error("Couldn’t join the league. Try again.");
          }
          this.loading = false;
        },
      });

    this.subscriptions.push(sub);
  }

  refreshData(): void {
    this.loadData();
  }

  closeSuccessModal(): void {
    this.showSuccessModal = false;
    this.createdLeagueCode = "";
  }
}

/* filepath: frontend/src/app/components/fixture-form/fixture-form.component.ts */
import { Component, OnInit } from "@angular/core";
import { FormBuilder, FormGroup, Validators } from "@angular/forms";
import { Router, ActivatedRoute } from "@angular/router";
import { TeamService } from "../../services/team.service";
import { FixtureService } from "../../services/fixture.service";
import { Team } from "../../models/team.model";
import { ToastService } from "../../services/toast.service";

@Component({
  selector: "app-fixture-form",
  templateUrl: "./fixture-form.component.html",
  styleUrls: ["./fixture-form.component.scss"],
})
export class FixtureFormComponent implements OnInit {
  fixtureForm: FormGroup;
  teams: Team[] = [];
  gameweeks = Array.from({ length: 38 }, (_, i) => i + 1);
  loading = false;
  isEdit = false;
  fixtureId?: number;
  private originalWeek?: number;

  constructor(
    private toast: ToastService,
    private fb: FormBuilder,
    private teamService: TeamService,
    private fixtureService: FixtureService,
    private router: Router,
    private route: ActivatedRoute
  ) {
    this.fixtureForm = this.fb.group({
      homeTeamId: ["", [Validators.required]],
      awayTeamId: ["", [Validators.required]],
      matchDate: ["", [Validators.required]],
      gameweek: [
        "",
        [Validators.required, Validators.min(1), Validators.max(38)],
      ],
      homeScore: [""],
      awayScore: [""],
      status: ["upcoming"],
    });
  }

  ngOnInit(): void {
    this.loadTeams();

    // Check if we're editing
    const id = this.route.snapshot.params["id"];
    if (id) {
      this.isEdit = true;
      this.fixtureId = parseInt(id);
      this.loadFixture(this.fixtureId);
    }
  }

  loadTeams(): void {
    this.teamService.getAllTeams().subscribe({
      next: (response) => {
        if (response.success) {
          this.teams = response.data;
        }
      },
      error: (error) => {
        console.error("Error loading teams:", error);
      },
    });
  }

  loadFixture(id: number): void {
    this.fixtureService.getFixtureById(id).subscribe({
      next: (response) => {
        if (response.success) {
          const fixture = response.data;
          this.originalWeek = fixture.gameweek;
          this.fixtureForm.patchValue({
            homeTeamId: fixture.homeTeamId,
            awayTeamId: fixture.awayTeamId,
            matchDate: this.formatUTCToDateTimeLocal(fixture.matchDate),
            gameweek: fixture.gameweek,
            homeScore: fixture.homeScore,
            awayScore: fixture.awayScore,
            status: fixture.status,
          });
        }
      },
      error: (error) => {
        console.error("Error loading fixture:", error);
      },
    });
  }

  scoreEdited(): void {
    const {homeScore, awayScore} = this.fixtureForm.value;
    if (Number.isInteger(homeScore) && Number.isInteger(awayScore)) {
      this.fixtureForm.patchValue({status: "finished"});
    }
  }

  get resultError(): string {
    if (!this.isEdit) return "";
    const {homeScore, awayScore, status} = this.fixtureForm.value;
    const scores = [homeScore, awayScore].filter(value => value != null && value !== "");
    if (scores.some(value => !Number.isInteger(value) || value < 0 || value > 20)) {
      return "Use whole numbers from 0 to 20 for both scores.";
    }
    if (scores.length === 1 || (status === "finished" && !scores.length)) {
      return "Enter both scores for a finished match, including zeroes.";
    }
    if (scores.length && status !== "finished") {
      return "Choose Finished or clear both scores to keep this match live or upcoming.";
    }
    return "";
  }

  getTeamById(id: number): Team | undefined {
    return this.teams.find((team) => team.id === id);
  }

  onSubmit(): void {
    if (this.loading || this.resultError) return;
    if (this.fixtureForm.valid) {
      const formData = this.fixtureForm.value;

      // Validate different teams
      if (formData.homeTeamId === formData.awayTeamId) {
        this.toast.error("Select different home and away teams.");
        return;
      }

      const matchDate = this.formatDateTimeLocalToUTC(formData.matchDate);
      const payload = {
        ...formData,
        matchDate,
      };

      this.loading = true;

      const operation = this.isEdit
        ? this.fixtureService.updateFixture(this.fixtureId!, payload)
        : this.fixtureService.createFixture(payload);

      operation.subscribe({
        next: (response) => {
          if (!response.success) {
            this.loading = false;
            this.toast.error("Couldn’t save the fixture. Try again.");
            return;
          }
          this.toast.success(this.isEdit ? "Fixture updated" : "Fixture created");
          this.router.navigate(["/fixtures"], {queryParams: {gameweek: formData.gameweek}});
        },
        error: (error) => {
          console.error(
            `Error ${this.isEdit ? "updating" : "creating"} fixture:`,
            error
          );
          this.toast.error("Couldn’t save the fixture. Try again.");
          this.loading = false;
        },
      });
    } else {
      // Mark all fields as touched to show validation errors
      Object.keys(this.fixtureForm.controls).forEach((key) => {
        this.fixtureForm.get(key)?.markAsTouched();
      });
    }
  }

  cancel(): void {
    if (this.isEdit) {
      this.router.navigate(["/fixtures"], {queryParams: {gameweek: this.originalWeek}});
    } else {
      this.router.navigate(["/admin"]);
    }
  }

  // Validation helper methods
  isFieldInvalid(fieldName: string): boolean {
    const field = this.fixtureForm.get(fieldName);
    return field ? field.invalid && (field.dirty || field.touched) : false;
  }

  getFieldError(fieldName: string): string {
    const field = this.fixtureForm.get(fieldName);
    if (field?.errors) {
      const labels: Record<string, string> = {
        homeTeamId: "Home team", awayTeamId: "Away team", gameweek: "Gameweek", matchDate: "Match date and time"
      };
      const label = labels[fieldName] ?? fieldName;
      if (field.errors["required"]) return `${label} is required`;
      if (field.errors["min"])
        return `${label} must be at least ${field.errors["min"].min}`;
      if (field.errors["max"])
        return `${label} must be at most ${field.errors["max"].max}`;
    }
    return "";
  }



  // Convert datetime-local input to UTC ISO string for backend
  formatDateTimeLocalToUTC(datetimeLocal: string): string {
    if (!datetimeLocal) return '';
    // Create a Date object from the datetime-local input (treats as local time)
    const localDate = new Date(datetimeLocal);
    // Convert to UTC ISO string
    return localDate.toISOString();
  }

  // Convert UTC ISO string to datetime-local format for form input
  formatUTCToDateTimeLocal(utcIso: string | Date): string {
    if (!utcIso) return '';
    const d = new Date(utcIso);
    const pad = (n: number) => String(n).padStart(2, '0');
    const yyyy = d.getFullYear();
    const mm = pad(d.getMonth() + 1);
    const dd = pad(d.getDate());
    const hh = pad(d.getHours());
    const mi = pad(d.getMinutes());
    return `${yyyy}-${mm}-${dd}T${hh}:${mi}`;
  }
}

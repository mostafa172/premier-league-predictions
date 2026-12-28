import { Component } from "@angular/core";
import { RouterLink } from "@angular/router";

@Component({
  standalone: true,
  imports: [RouterLink],
  template: `
    <section class="app-page">
      <h1>Admin</h1>
      <nav aria-label="Admin tools">
        <a class="card" routerLink="/admin/bonus-menus">
          <i class="fa-solid fa-rotate" aria-hidden="true"></i>
          <span><strong>Bonus menus</strong>Review and regenerate bonuses before the first pick.</span>
          <i class="fa-solid fa-chevron-right" aria-hidden="true"></i>
        </a>
        <a class="card" routerLink="/admin/audit-logs">
          <i class="fa-solid fa-clock-rotate-left" aria-hidden="true"></i>
          <span><strong>Audit logs</strong>Review user activity, syncs and errors.</span>
          <i class="fa-solid fa-chevron-right" aria-hidden="true"></i>
        </a>
        <a class="card" routerLink="/admin/errors">
          <i class="fa-solid fa-heart-pulse" aria-hidden="true"></i>
          <span><strong>Error monitoring</strong>Check service health and recent failures.</span>
          <i class="fa-solid fa-chevron-right" aria-hidden="true"></i>
        </a>
        <a class="card" routerLink="/admin/import-fixtures">
          <i class="fa-solid fa-file-import" aria-hidden="true"></i>
          <span><strong>Import fixtures</strong>Choose matches from other competitions.</span>
          <i class="fa-solid fa-chevron-right" aria-hidden="true"></i>
        </a>
        <a class="card" routerLink="/admin/fixtures">
          <i class="fa-solid fa-calendar-plus" aria-hidden="true"></i>
          <span><strong>Create fixture</strong>Enter teams and kickoff time manually.</span>
          <i class="fa-solid fa-chevron-right" aria-hidden="true"></i>
        </a>
      </nav>
    </section>
  `,
  styleUrls: ["./admin.component.scss"],
})
export class AdminComponent {}

/* filepath: frontend/src/app/app-routing.module.ts */
import { AuthService } from "./services/auth.service";
import { NgModule, inject } from "@angular/core";
import { CanActivateFn, Router, RouterModule, Routes } from "@angular/router";
import { AuthComponent } from "./components/auth/auth.component";
import { FixturesComponent } from "./components/fixtures/fixtures.component";
import { PredictionsComponent } from "./components/predictions/predictions.component";
import { LeaderboardComponent } from "./components/leaderboard/leaderboard.component";
import { FixtureFormComponent } from "./components/fixture-form/fixture-form.component";
import { LeaguesComponent } from "./components/leagues/leagues.component";
import { LeagueDetailComponent } from "./components/league-detail/league-detail.component";
import { AuthGuard } from "./guards/auth.guard";

const adminOnly: CanActivateFn = () =>
  inject(AuthService).getCurrentUser()?.isAdmin ||
  inject(Router).createUrlTree(["/predictions"]);

const routes: Routes = [
  { path: "", redirectTo: "/predictions", pathMatch: "full" },
  { path: "auth", component: AuthComponent },
  { path: "fixtures", component: FixturesComponent, canActivate: [AuthGuard] },
  {
    path: "predictions",
    component: PredictionsComponent,
    canActivate: [AuthGuard],
  },
  {
    path: "leaderboard",
    component: LeaderboardComponent,
    canActivate: [AuthGuard],
  },
  {
    path: "leagues",
    component: LeaguesComponent,
    canActivate: [AuthGuard],
  },
  {
    path: "leagues/:id",
    component: LeagueDetailComponent,
    canActivate: [AuthGuard],
  },
  {
    path: "admin",
    canActivate: [AuthGuard, adminOnly],
    loadComponent: () => import("./components/admin/admin.component").then(m => m.AdminComponent),
  },
  {
    path: "admin/bonus-menus",
    canActivate: [AuthGuard, adminOnly],
    loadComponent: () => import("./components/admin/bonus-menus.component").then(m => m.BonusMenusComponent),
  },
  {
    path: "admin/errors",
    canActivate: [AuthGuard, adminOnly],
    loadComponent: () => import("./components/monitor/monitor.component").then(m => m.MonitorComponent),
  },
  {
    path: "admin/audit-logs",
    canActivate: [AuthGuard, adminOnly],
    loadComponent: () => import("./components/audit-logs/audit-logs.component").then(m => m.AuditLogsComponent),
  },
  {
    path: "admin/import-fixtures",
    canActivate: [AuthGuard, adminOnly],
    loadComponent: () => import("./components/fixture-import/fixture-import.component").then(m => m.FixtureImportComponent),
  },
  {
    path: "admin/fixtures",
    component: FixtureFormComponent,
    canActivate: [AuthGuard, adminOnly],
  },
  {
    path: "admin/fixtures/:id",
    component: FixtureFormComponent,
    canActivate: [AuthGuard, adminOnly],
  },
  { path: "**", redirectTo: "/auth" },
];

@NgModule({
  imports: [RouterModule.forRoot(routes)],
  exports: [RouterModule],
})
export class AppRoutingModule {}
